# Phase 03 — Unified Standing-Water Core, Organic Shorelines & Shared Planar Reflections

> **Depends on:** Phase 01 (`WaterSimSharedUniforms` from `src/world/waterSimulation.ts`) and Phase 02 (live stream-mouth outflow velocity & foam in `tWaterField` / `tWaterHeight`)
> **Unlocks:** Phase 05 (visible wading/swimming/splash wakes on lakes & bog pools), future trail rainwater puddles (`R8`)
> **Requirements addressed:** R2, R3 (standing-water shader integration), R6 (standing water), R8 (puddle preset & contract)

---

## 1. Objective

Bring **every standing water body**—freshwater lakes, bog pools, and the extensible preset for future trail rainwater puddles—to the **exact same level of visual realism**:

1. Extract **one shared standing-water GLSL core** used by both [waterSurface.ts](../../src/world/waterSurface.ts) (bog pools) and [freshwaterMeshes.ts](../../src/world/freshwaterMeshes.ts) (freshwater lakes), differing only in physical optical presets (`bogPool`, `freshwaterLake`, `trailPuddle`).
2. Enforce **strictly organic water boundaries everywhere** (no straight lines, faceted triangles, or hard angles) by upgrading freshwater lakes to smooth signed-depth maps + organic multi-octave shoreline feathering.
3. Share **one dynamic planar reflection render pass** across all standing water—snapping to whichever water elevation (`SWAMP_WATER_Y` or the nearest visible `lake.waterY`) is active so freshwater lakes gain the same crisp forest/sky reflections as bog pools at zero extra render-pass cost.
4. Add **shelter-occluded raindrop ripples** (`shelterGeometry.ts`) and **live Phase 01 GPU heightfield normal/reflection distortion** to all standing water.

---

## 2. Architecture & Modules to Create / Touch

### New Files
1. **`src/world/waterDepthTexture.ts`** *(shared convex-safe smoothed signed-depth texture baker)*
   - Extracts and generalizes `buildSmoothBogDepthTexture` from `waterSurface.ts` so **bog pools, freshwater lakes, and future trail puddles** all bake organic, Gaussian-smoothed, convex-safe depth textures (`R` = convex-safe shoreline depth, `G` = body depth).
   - Preserves stream-mouth continuity for freshwater lakes (`getStreamSampleAt` blending).
   - Pure/deterministic math testable without WebGL.
2. **`src/world/waterDepthTexture.test.ts`** *(colocated Node/tsx tests)*
3. **`src/world/standingWaterShader.ts`** *(single authoritative standing-water shader + preset factory)*
   - Defines `StandingWaterPresetId = 'bogPool' | 'freshwaterLake' | 'trailPuddle'` and `StandingWaterPreset` config.
   - Builds `THREE.ShaderMaterial` combining:
     - Multi-directional wind swells & capillary chop scaled by `uWindWaveScale` (`1.0` lakes/bog, `0.0` puddles)
     - Organic noise-perturbed shoreline feathering & subtle meniscus lip (zero straight edges)
     - Synchronized shoreline swash (exact formula parity with terrain wet-bank shader)
     - Shelter-occluded procedural `rainRippleGrad` using `shelterShader` (`shelterContains(vWorldPos, 0.0, true)`)
     - Live Phase 01 GPU simulation sampling (`uWaterSimHeight` + `uWaterSimField`, 1 tap per texture, smooth perimeter fade)
     - Schlick Fresnel + planar reflection UV distortion + analytical sky/treeline fallback
     - Preset-driven optical color absorption (humic peat vs. clear lake vs. muddy sky-mirror puddle)
     - Exponential fog (`FogExp2`) + Three.js tonemapping & colorspace includes.
4. **`src/world/waterReflection.ts`** *(shared single-pass dynamic planar reflection controller)*
   - Extracts the reflection camera, conservative horizontal-disc frustum cull, oblique near-plane clipping (Eric Lengyel), and `WebGLRenderTarget` ownership from `waterSurface.ts`.
   - Manages an array of `ReflectiveWaterTarget` descriptors (`id`, `waterY`, `centerX`, `centerZ`, `radius`, `meshes`, `material`, `priorityBias`) and selects **at most one** active plane per frame with hysteresis.
5. **`src/world/waterReflection.test.ts`** *(colocated Node/tsx tests for target selection, hysteresis, and frustum culling)*
6. **`tests/water-standing-rendering.html`** + **`scripts/check-water-standing-rendering.mjs`** *(deterministic headless Chrome GPU verification fixture)*

### Touched Existing Files
- **`src/world/waterSurface.ts`**: Refactor to consume `waterDepthTexture.ts` and `standingWaterShader.ts` (`preset: 'bogPool'`), delegating planar reflection rendering to `waterReflection.ts`. **Preserve** exported `smoothDepthTex`, `centerX`, `centerZ`, `radius`, and exact terrain wet-bank swash synchronization.
- **`src/world/freshwaterMeshes.ts`**:
  - Bake a compact smoothed signed-depth `DataTexture` per lake (`128×128` for radius ≤ 40 m, `256×256` for larger lakes) using `waterDepthTexture.ts` (preserving stream-mouth depth blending).
  - Switch lake meshes to `standingWaterShader.ts` (`preset: 'freshwaterLake'`), passing `shelters.uniforms`, `waterSim.uniforms`, and weather/rain state (`weather?: WeatherId` forwarded from `architectureAndProps.ts`).
  - Register each lake as a `ReflectiveWaterTarget` with `SharedWaterReflectionController`.
- **`src/world/architectureAndProps.ts`**:
  - Create one `SharedWaterReflectionController`, register the bog pool disc + all freshwater lakes, and route `propsCtx.renderWaterReflection(...)` through it.
  - Pass `shelters` and `waterSim.uniforms` into `createReflectiveBogWater` and `createFreshwaterSystem`, and forward `weather` to `freshwaterSystem.updateUniforms(...)`.
  - Register all new textures/materials/render targets through `worldResources.ts` for leak-free disposal.

---

## 3. Technical Specification

### 3.1 Standing-Water Presets (`StandingWaterPreset`)

| Parameter | `bogPool` | `freshwaterLake` | `trailPuddle` *(future R8 contract)* |
| :--- | :--- | :--- | :--- |
| `uWindWaveScale` | `1.0` | `1.0` | **`0.0`** *(strictly zero wind waves)* |
| `uSwashScale` | `1.0` *(terrain-synced)* | `0.65` | `0.0` *(fill level drives shore expansion)* |
| `uOrganicEdgeAmp` | `0.018` m | `0.032` m | `0.025` m |
| `uRainRippleScale` | `1.0` | `1.0` | `1.15` *(extra crisp micro-rings in calm puddle)* |
| `uSimNormalScale` | `1.0` | `1.0` | `1.15` |
| `uFillOffset` | `0.0` | `0.0` | Dynamic `[-0.15..+0.05]` m driven by rain accumulation |
| Optical tint (shallow → deep) | Humic tea-brown (`#100803` → `#030201`), tight opaque ramp | Clear olive-amber (`#111d18`) → cool slate-teal (`#050c10`), gentle shallow translucency | Muddy-umber shallow tint (`#1c160f`), high grazing mirror Fresnel |
| `depthWrite` | `true` | `false` *(preserves visible shallow bed & stream-mouth fade)* | `false` *(soft muddy feathering onto trail terrain)* |

### 3.2 Enforcing Strictly Organic Water Boundaries

Why freshwater lakes currently risk angular shorelines:
- `freshwaterMeshes.ts` currently stores `aDepth` only at vertices of a `56×56` disc and discards at `vDepth < -0.18` with linear `smoothstep(-0.06, 0.22, vDepth)`. Where a steep bank cuts diagonally across coarse mesh quads, linear vertex interpolation produces straight polygon edges and sharp corners.

Phase 03 eliminates this permanently for **all** standing water:
1. **Per-body smoothed signed-depth map (`waterDepthTexture.ts`):**
   - Evaluates exact `waterY - getTerrainHeight(wx, wz)` (plus stream-mouth continuity for lakes) onto a 2D float buffer, applies separable Gaussian smoothing + convex-safe erosion so convex spits never Z-clip while concave coves curve smoothly.
   - Encodes `(safeDepth, bodyDepth)` into an `RG`/`RGBA` `DataTexture` with linear filtering (same encoding range/precision proven in `waterSurface.ts`).
2. **Multi-octave organic shoreline jitter in fragment shader:**
   - Perturbs `effDepth` with smooth low- and mid-frequency world-space value noise (`edgeCurve`, amplitude `uOrganicEdgeAmp`) before computing `edgeAlpha = smoothstep(-0.005, edgeFeather, effDepth)`.
   - Because perturbation operates in continuous world `(x, z)` space on a Gaussian-smoothed signed depth field, shoreline contours are **guaranteed curved and organic** regardless of underlying mesh triangle orientation.
3. **Terrain wetness compatibility:**
   - Bog pools retain the exact `swashShift` phase equation so terrain shoreline wetness/roughness in `terrainChunkManager` stays in lockstep (`npm run test:rendering` passes unchanged).

### 3.3 Dynamic Single-Pass Planar Reflection Selection (`waterReflection.ts`)

Instead of hardcoding reflection rendering to `SWAMP_WATER_Y`, `SharedWaterReflectionController.render(renderer, scene, mainCamera, enabled)` does:

1. If `!enabled`, set `uHasReflection = 0.0` on all registered targets and return `false`.
2. Build the main camera frustum once (zero allocations, reusing scratch `Matrix4`/`Frustum`).
3. For each registered target (bog disc + each freshwater lake):
   - Skip if `!target.visible` or `camWorldPos.y <= target.waterY + 0.03`.
   - Run the existing conservative horizontal-disc frustum test (preserving partial-disc views when the player is inside the disc).
   - Score visible candidates by **distance from camera to the disc edge** (`max(0, hypot(camX - cx, camZ - cz) - radius)`), applying a small sticky hysteresis bonus (`-6.0 m`) to the previously active target so walking on a ridge between a lake and the bog never rapidly alternates reflections.
4. For the single winning target:
   - Set `uHasReflection = 0.0` on all *other* targets whose `|other.waterY - winner.waterY| > 0.05` (they seamlessly use the analytical sky + treeline fallback).
   - Hide all meshes sharing `winner.waterY`, align the reflection camera and Eric Lengyel oblique clip plane to `winner.waterY`, render **once** into the shared `reflectionRT`, restore visibility, and write `uTextureMatrix` + `uHasReflection = 1.0` to all targets at `winner.waterY`.
   - Preserve the `isSoftwareGl` half-rate skip optimization from `waterSurface.ts`.

### 3.4 Shelter-Occluded Rain Ripples & Live Heightfield Integration

Inside `standingWaterShader.ts`:

```glsl
// 1. Live GPU shallow-water heightfield (Phase 01) — single tap + smooth edge fade
vec2 simUv = (p - uWaterSimOrigin) / max(uWaterSimSpan, 0.001);
float simEdge = min(min(simUv.x, 1.0 - simUv.x), min(simUv.y, 1.0 - simUv.y));
float simFade = smoothstep(0.0, 0.10, simEdge) * uWaterSimEnabled;
vec4 simH = simFade > 0.001 ? texture2D(uWaterSimHeight, clamp(simUv, 0.002, 0.998)) : vec4(0.0);
vec4 simF = simFade > 0.001 ? texture2D(uWaterSimField,  clamp(simUv, 0.002, 0.998)) : vec4(0.0);

// 2. Wind swells (suppressed cleanly when uWindWaveScale == 0.0 for trail puddles)
vec2 grad = windWaveGrad(p, t, windNorm, wd, shoreCalm, distFade) * uWindWaveScale;

// 3. Shelter-occluded procedural raindrop ripples
if (uRainIntensity > 0.02 && dist < 42.0) {
  bool covered = shelterContains(vWorldPos, 0.0, true);
  if (!covered) {
    float rainFade = (1.0 - smoothstep(14.0, 42.0, dist)) * uRainIntensity * uRainRippleScale;
    grad += rainRippleGrad(p, t) * (0.095 * rainFade);
  }
}

// 4. Add live GPU wake/splash slopes (bends planar reflection, Fresnel, and sun glints!)
grad += simH.ba * (uSimNormalScale * simFade);

vec3 nrm = normalize(vec3(-grad.x, 1.0, -grad.y));
```

- Notice that **Planar Reflection UV distortion** uses `nrm.xz` directly—and we ensure `distortMag` responds to **both** `windNorm` AND live sim slope magnitude (`max(windDistort, length(simH.ba) * 0.14)`), so even in dead-calm mirror weather or a zero-wind trail puddle, a wake or dropped stone dramatically ripples the mirrored trees and sky!
- **Automatic stream-mouth inflow coupling:** Because Phase 02 already writes stream outflow velocity & ripples into `tWaterField` and `tWaterHeight` slightly past `progress > 0.90`, freshwater lakes sampling `uWaterSimHeight` and `uWaterSimField` automatically receive fanning ripples, disturbed reflections, and trailing bubbly foam right where every brook pours into the lake—with zero hard seam.

---

## 4. Test Plan & Acceptance Criteria

### Automated Unit Tests (`npm test`)
- [ ] **`src/world/waterDepthTexture.test.ts`**:
  - Verifies Gaussian-smoothed depth texture output has finite values, smooth shoreline transition, and preserves stream-mouth depth continuity on freshwater lakes.
  - Verifies `trailPuddle` preset defaults (`uWindWaveScale === 0`, `uSwashScale === 0`).
- [ ] **`src/world/waterReflection.test.ts`**:
  - Selects bog pool when player is in the bog, switches cleanly to a freshwater lake when looking at a hill lake, maintains hysteresis so borderline distances do not thrash, preserves partial-disc visibility when camera is inside the disc, and disables all reflections cleanly when `enabled = false`.
- [ ] **Existing regression suite:** All existing tests (`terrainMath.test.ts`, `shelters.test.ts`, `streamBuilder.test.ts`, `waterPhysics.test.ts`, `worldResources.test.ts`, etc.) pass unchanged.

### Automated GPU Fixtures
- [ ] **Existing `npm run test:rendering`** (`shelter-rendering.html`): Passes unchanged, proving bog terrain shoreline wetness & swash sync remain intact.
- [ ] **New `scripts/check-water-standing-rendering.mjs` (`tests/water-standing-rendering.html`)**:
  - Renders `bogPool`, `freshwaterLake`, and `trailPuddle` patches under identical test conditions:
    1. **Rain + Shelter Occlusion:** Places a `ShelterGeometry` roof over half of a lake patch in `'storm'` weather; asserts normal/color variance under the roof is near-flat while exposed water shows strong rain ripples.
    2. **Zero-Wind Puddle Invariant:** Renders `trailPuddle` with `uWindStrength = 1.5`, `uRainIntensity = 0.0`, no impulses; asserts surface variance is near-zero (no wind waves), then injects a Phase 01 ripple impulse and asserts strong visible reflection/specular distortion.
    3. **Organic Edge Check:** Samples alpha transition pixels around a tilted/irregular lake basin and asserts smooth curved alpha gradient with no jagged polygon stair-stepping.
    4. **Reflection Distortion:** Injects a live Phase 01 ripple into a calm planar-reflective lake/bog surface and asserts rendered pixel difference against the calm baseline.

### Visual Verification Checklist (Live Game)
- [ ] **Freshwater Lake parity:** Teleport via `F8` to a freshwater lake:
  - Crisp planar reflection of surrounding pines, hills, and sky appears on the lake surface (same clarity as bog pools).
  - Turning wind up (`F8` wind override) creates realistic multi-directional wind swells, specular sun glints, and subtle shore lapping—no repetitive 3-sine grid pattern.
  - Walk along the entire lake shoreline: every cove and bank curves organically with soft feathering and **zero straight polygon edges or sharp angles**.
  - Inspect a stream mouth entering the lake: seamless visual blend with zero shoreline gap or harsh line.
- [ ] **Bog Pool parity:** Teleport to the peat bog:
  - Humic dark tea-brown color, planar mirror reflection, and wet peat-bank shoreline swash match or exceed previous quality.
- [ ] **Rain + Shelter check:** Set weather to `Rain` / `Storm` in `F8`:
  - Both freshwater lakes and bog pools display crisp concentric raindrop ripples.
  - Pitch a tent overhanging a shallow shoreline (or stand near a waterfront cabin overhang): water directly under the roof remains calm while rain ripples right outside the drip line.
- [ ] **Live Phase 01 ripple check:** While standing at a calm freshwater lake or bog pool, click **"Drop Test Ripple"** in `F8`:
  - Expanding 3D-shaded wave rings visibly propagate across the water and **physically warp the mirrored trees/sky reflection** and sun glints!
- [ ] **Perf toggle check:** Toggle `perfReflectionsEnabled` off/on in `F8`: both bog pools and freshwater lakes cleanly switch between planar reflection and analytical sky fallback, and only **1** reflection pass runs per frame.

---

## 5. Exit Criteria

- `npm test`, `npm run lint`, `npm run build`, `npm run test:rendering`, and `node scripts/check-water-standing-rendering.mjs` all pass.
- Manual visual checklist verified on both a freshwater lake and a bog pool.
- Changes committed cleanly in a small batch before starting Phase 04.
