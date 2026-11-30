# Phase 01 — Water Simulation Core & Live Debug Visualizer

> **Depends on:** None (first phase)
> **Unlocks:** Phases 02–06 (all water shaders, stream flow, movable boulders, player/prop impulses)
> **Requirements addressed:** R3, Non-Functional (WebGL2, quality scaling, zero-alloc loop, testability, `F8` debug visualizer)

---

## 1. Objective

Build and verify the standalone, player-centered, texel-snapped **2D GPU Shallow-Water & Obstacle Simulation** using Three.js's built-in `GPUComputationRenderer` (`three/examples/jsm/misc/GPUComputationRenderer.js`)—without altering any existing water meshes yet.

At the end of Phase 01, the simulation runs stably in WebGL2, scrolls cleanly around the player with zero smearing, reflects waves off solid obstacles, absorbs waves cleanly at its outer border, degrades gracefully across quality tiers/software GL, and can be inspected and stress-tested live through the `F8` debug panel.

---

## 2. Architecture & Modules to Create / Touch

### New Files
1. **`src/world/waterSimulationMath.ts`** *(pure, renderer-free TypeScript — unit testable in Node)*
   - Tier config lookup (`QualityTier` → resolution, world span, substep cadence).
   - Texel-snapped world origin & integer scroll-delta calculation.
   - World `(x, z)` ↔ simulation UV `[0..1]^2` mapping and perimeter edge-fade math.
   - CFL-safe wave speed clamping & damping constants.
   - Pre-allocated uniform packing helpers for bounded impulses and obstacles.
2. **`src/world/waterSimulationMath.test.ts`** *(colocated Node/tsx tests)*
3. **`src/world/waterSimulation.ts`** *(imperative Three.js WebGL2 GPU controller)*
   - Owns `GPUComputationRenderer`, ping-pong float/half-float render targets, capability fallback detection, neutral fallback texture, uniform bindings, and disposal.
   - Exposes `WaterSimulationController` (shared uniform block consumed by Phases 02–05).
4. **`src/world/waterSimulationDebug.ts`** *(lightweight PIP debug overlay renderer)*
   - Draws a compact corner quad directly from the live GPU textures (`height`, `normals`, `obstacles`, `foam`) using a false-color visualization shader—zero GPU→CPU `readPixels` stall during gameplay.
5. **`tests/water-sim-core.html`** + **`scripts/check-water-sim-core.mjs`** *(deterministic headless Chrome WebGL2 verification fixture)*

### Touched Existing Files
- **`src/game/debugTypes.ts`**: Add `WaterDebugMode = 'off' | 'height' | 'normals' | 'obstacles' | 'foam'`, `waterSimEnabled`, `waterDebugMode`, and `triggerTestWaterRipple` to `DebugSnapshot` / `DebugActions`.
- **`src/components/DebugOverlay.tsx`** *(or whichever component renders the `F8` Perf/Debug panel)*: Add a compact **Water Sim** section with:
  - Enable/disable toggle (`waterSimEnabled`)
  - Debug view selector (`Off | Height | Normals | Obstacles | Foam`)
  - **"Drop Test Ripple"** button (and optional **"Place Test Obstacle"** toggle) for instant visual verification
  - Live readout of active grid size (`512×512 / 32m`, `256×256 / 16m`, etc.) and impulse/obstacle counts.
- **`src/world/architectureAndProps.ts` & runtime loop (`src/components/MetsavaikusWorld.tsx` / `src/components/runtime/`)**:
  - Instantiate `WaterSimulationController` during world init, register disposal via `worldResources.ts` (`ownComposite`), step it once per frame with clamped `dt` (`src/game/frameTiming.ts`), and render the optional debug PIP quad after the main scene pass when `waterDebugMode !== 'off'`.

---

## 3. Technical Specification

### 3.1 Quality Tier Configuration (Decision 1-A)

| `QualityTier` (`qualityGovernor.ts`) | Resolution | World Span | Cell Size | Update Cadence | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `4` (`ultra`) / `3` (`high`) | `512 × 512` | `32 m × 32 m` | `6.25 cm` | Every frame (60 Hz fixed substeps) | Wide lake-wake radius + crisp small-stone detail |
| `2` (`balanced`) | `256 × 256` | `16 m × 16 m` | `6.25 cm` | Every frame (60 Hz fixed substeps) | Identical small-stone sharpness, 4× lower fillrate |
| `1` (`low`) | `128 × 128` | `16 m × 16 m` | `12.5 cm` | Every frame (or 30 Hz capped) | Smooth wakes, low GPU load |
| `0` (`minimal`) or `isSoftwareGl` | Disabled (`1×1` neutral) | — | — | Skipped | Zero GPU overhead; shaders read neutral `(0,0,0,0)` |

*Note on tier switching:* Rebuilding `GPUComputationRenderer` render targets happens **only** when the active `(resolution, span)` tuple actually changes (with quality-governor hysteresis), disposing old render targets immediately to prevent VRAM leaks.

### 3.2 Texture & Channel Layout (Zero-Branch Single-Tap Shader Consumption)

Verify WebGL2 float/half-float renderability once on init (`renderer.capabilities.isWebGL2`, `EXT_color_buffer_half_float` / `EXT_color_buffer_float`). Prefer `THREE.HalfFloatType` (half the bandwidth of `FloatType`, sufficient precision for `[-0.35, +0.35]` m waves); fall back to `THREE.FloatType`, or neutral disabled mode if neither renderable float target is supported.

#### Variable A — `tWaterHeight` (`RGBA` HalfFloat, ping-pong)
| Channel | Meaning | Range | Notes |
| :--- | :--- | :--- | :--- |
| `R` | Surface height displacement `h` | `[-0.35, +0.35]` m | Clamped every substep to guarantee no blow-up |
| `G` | Vertical velocity `v_y` (`dh/dt`) | `[-2.5, +2.5]` m/s | Symplectic Euler integration with viscous damping |
| `B` | Surface slope `dh/dx` | dimensionless | Precomputed central difference in the same pass |
| `A` | Surface slope `dh/dz` | dimensionless | Allows Phases 02–03 to fetch height + normal in **1 texture tap** |

#### Variable B — `tWaterField` (`RGBA` HalfFloat, ping-pong)
| Channel | Meaning | Range | Notes |
| :--- | :--- | :--- | :--- |
| `R` | Solid obstacle / dry-bank mask `solid` | `[0, 1]` | `1.0` = immovable bank/rock or dynamic boulder; reflects waves (Neumann zero-flux boundary) |
| `G` | Local background flow `baseVx` | `[-4.0, +4.0]` m/s | `0` in lakes/bog/puddles; populated by stream velocity field in Phase 02 |
| `B` | Local background flow `baseVz` | `[-4.0, +4.0]` m/s | Populated by stream velocity field in Phase 02 |
| `A` | Advected wake/splash foam `foam` | `[0, 1]` | Injected by impulses & high-slope wakes; advected by `(baseVx, baseVz)` and decayed exponentially |

### 3.3 Texel-Snapped Scrolling (Zero Smearing)

```ts
export interface SimGridWindow {
  originX: number; // world X of UV (0, 0) corner, snapped to cellSize
  originZ: number; // world Z of UV (0, 0) corner, snapped to cellSize
  cellSize: number;
  span: number;
  resolution: number;
}
```

- Every frame, compute desired corner:
  `nextOriginX = Math.floor((focusX - span * 0.5) / cellSize) * cellSize`
  `nextOriginZ = Math.floor((focusZ - span * 0.5) / cellSize) * cellSize`
- Integer texel shift:
  `shiftTexelsX = Math.round((nextOriginX - prevOriginX) / cellSize)`
  `shiftTexelsZ = Math.round((nextOriginZ - prevOriginZ) / cellSize)`
- Inside the GPU shader, read previous-frame texels at `prevUv = uv + vec2(shiftTexelsX, shiftTexelsZ) * invRes`.
- Because `(shiftTexelsX, shiftTexelsZ)` are exact integers, `prevUv` lands on exact texel centers (`NearestFilter` or zero-offset `LinearFilter`), causing **zero cumulative blurring** as the player walks across the map.
- Any `prevUv` outside `[0, 1]` (or teleport jumps where `|shiftTexels| >= resolution`) resets cleanly to `(0, 0, 0, 0)`.

### 3.4 Wave Solver & Numerical Stability

- Fixed substep `SIM_DT = 1 / 60` (at most 2 substeps per rendered frame, discarding longer stalls per `src/game/frameTiming.ts`).
- Wave propagation speed `c` is clamped to satisfy the 2D CFL stability limit:
  $$c_{\max} = 0.42 \cdot \frac{\text{cellSize}}{\text{SIM\_DT}}$$
  For `cellSize = 0.0625 m`, $c_{\max} \approx 1.57\text{ m/s}$ (natural speed for shallow woodland ripples and lake wakes; visually tuned around `0.95–1.35 m/s`).
- **Obstacle reflection (Neumann boundary):** When sampling the 4 neighbors (`±x`, `±z`) for the 2D Laplacian $\nabla^2 h$:
  - If the current texel has `solid > 0.5`, clamp `h = 0, vy = 0`.
  - If a neighbor has `solid > 0.5`, substitute the current texel's own `h` instead of the neighbor's `0`—this implements a physical zero-normal-derivative boundary so ripples **reflect cleanly off rocks, banks, and boardwalk pilings** instead of vanishing into a black hole.
- **Advection by background flow:** When `length(baseV) > 0.01` (used in Phase 02 streams), semi-Lagrangian backtrace `sampleUv = prevUv - baseV * (dt / span)` carries ripples and foam smoothly downstream.
- **Absorbing sponge perimeter:** Within the outer `8%` border of the grid, ramp velocity damping up smoothly (`smoothstep(0.0, 0.08, distToEdge)`) so outgoing waves dissipate cleanly without reflecting off the invisible bubble edge.

### 3.5 Renderer-Agnostic Input & Uniform Contracts

All pools are pre-allocated once at construction (zero per-frame allocations):

```ts
export const MAX_IMPULSES_PER_STEP = 16;
export const MAX_DYNAMIC_OBSTACLES = 32;

export interface WaterImpulse {
  x: number;
  z: number;
  radius: number;      // meters (clamped >= cellSize * 1.25)
  strength: number;    // negative = downward splash trough, positive = upward crest
  foam?: number;       // [0..1] foam burst injected into tWaterField.a
}

export interface WaterObstacle {
  x: number;
  z: number;
  radius: number;      // meters
  vx?: number;         // optional horizontal velocity (generates moving wake)
  vz?: number;
  submerged?: number;  // [0..1] mask weight
}

export interface WaterSimSharedUniforms {
  uWaterSimHeight: { value: THREE.Texture };     // RGBA: h, vy, dh/dx, dh/dz
  uWaterSimField: { value: THREE.Texture };      // RGBA: solid, baseVx, baseVz, foam
  uWaterSimOrigin: { value: THREE.Vector2 };     // snapped world (originX, originZ)
  uWaterSimSpan: { value: number };              // world span in meters (e.g. 16 or 32)
  uWaterSimEnabled: { value: number };           // 0.0 or 1.0
}
```

---

## 4. Test Plan & Acceptance Criteria

### Automated Unit Tests (`src/world/waterSimulationMath.test.ts`, run via `npm test`)
- [ ] **Texel snapping invariance:** Small sub-texel player movements produce `shiftTexels = (0, 0)`; crossing a texel boundary produces exact `±1` integer shift; teleporting > `span` triggers full reset flag.
- [ ] **Coordinate round-trip:** `worldToSimUv` and `simUvToWorld` match to `< 1e-6` across negative and positive world coordinates (`[-600, +600]`).
- [ ] **CFL safety clamp:** Any configured wave speed / cell size / dt combination outputs `courantNumber <= 0.45`.
- [ ] **Pool capping & zero NaN:** Pushing `> MAX_IMPULSES_PER_STEP` impulses or `> MAX_DYNAMIC_OBSTACLES` obstacles deterministically caps/prioritizes nearest entries without throwing or allocating.
- [ ] **Quality tier mapping:** Every `QualityTier (0..4)` and `isSoftwareGl = true` resolves to the exact expected resolution/span table.

### Automated GPU Fixture (`scripts/check-water-sim-core.mjs` + `tests/water-sim-core.html`)
- [ ] Injects a single centered impulse (`radius = 0.4 m`, `strength = -0.25`) into a `128×128` grid and steps 40 frames:
  - Asserts ring peak expands radially outward (`r(t=40) > r(t=15) > 0`).
  - Asserts zero `NaN` / `Infinity` pixels across the entire render target.
- [ ] Places a static circular obstacle (`radius = 0.8 m`) at `(+2.5 m, 0)` and injects an impulse at `(0, 0)`:
  - Asserts wave amplitude behind the obstacle is shadowed and reflected energy returns toward `(0, 0)`.
- [ ] Steps 180 frames after an impulse near the perimeter:
  - Asserts border sponge damps energy below `< 2%` of initial peak (no runaway boundary oscillation).
- [ ] Scrolls origin by `(+5, -3)` texels mid-wave and asserts the wave peak translates by exact integer texels without amplitude blow-up.

### Visual Verification Checklist (`F8` Debug Panel in Live Game)
- [ ] Open `F8` → enable Water Sim Debug overlay (`Height` view): corner PIP shows flat neutral mid-gray.
- [ ] Click **"Drop Test Ripple"**: clean concentric ripple ring expands smoothly, reaches the perimeter, and fades out without bouncing off the square border.
- [ ] Switch to `Normals` view: crisp opposing red/green slope gradients track the expanding ring.
- [ ] Toggle **"Place Test Obstacle"** and drop a ripple beside it: ripple visibly **bounces off** the circular obstacle in the `Height` view and leaves a shadowed zone behind it.
- [ ] Walk in circles while ripples are active: ripples stay **world-locked** (no jitter, no blur/smearing as the grid scrolls with the player).
- [ ] Toggle `waterSimEnabled` off/on and switch world seed / return to title: zero console warnings, zero WebGL errors, zero leaked textures in `F8` Perf texture count.

---

## 5. Exit Criteria

- `npm test`, `npm run lint`, `npm run build`, and `node scripts/check-water-sim-core.mjs` all pass.
- No visual or FPS regression in existing water rendering (production water shaders remain untouched until Phase 02).
- Changes committed cleanly in a small batch before starting Phase 02.
