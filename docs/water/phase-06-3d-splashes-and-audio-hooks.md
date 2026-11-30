# Phase 06 — 3D Airborne Splashes, Cascade Spray & Audio Hooks (`three.quarks`)

> **Depends on:** Phase 05 (`WaterDisturbanceEvent` queue from `src/world/waterInteraction.ts`)
> **Unlocks:** Complete 3D visual + acoustic water feedback; reusable `three.quarks` `BatchedRenderer` ready for future campfire sparks, smoke, and rain mist (Decision 3-B)
> **Requirements addressed:** R7, Decision 3-B (`three.quarks` v0.18.x)

---

## 1. Objective

Pair the 2D GPU water surface simulation with **3D airborne splash droplets, spray plumes, and cascade mist** powered by **`three.quarks`** (`BatchedRenderer`), synchronized with the existing declarative soundscape engine (`src/soundscape/`):

1. **Install & wrap `three.quarks` (`v0.18.x`):** Create a clean imperative `WaterSplashVfxSystem` (`src/world/waterSplashVfx.ts`) owning a single `BatchedRenderer`, procedural soft droplet/mist textures (zero external PNG assets), and bounded pooled particle emitters (zero per-frame allocations during steady play, clean disposal via `worldResources.ts`).
2. **Event-driven 3D bursts from `WaterDisturbanceEvent`:**
   - **Wading footsteps:** crisp low fan of sunlit/moonlit water droplets around the stepping foot.
   - **Swim strokes & player plunge:** wider foaming spray + arcing splash droplets scaled by impact energy.
   - **Thrown/kicked prop water entry:** vertical splash crown + arcing droplet burst scaled by prop mass/speed (`energy ∈ [0..1]`), accompanied by `water.splash` soundscape event.
   - **Steep stream cascades:** continuous subtle micro-mist/spray drift above high-slope (`slope >= 0.055`) stream chutes near the player.
   - **Heavy rain micro-splashes:** subtle low-density surface bounce droplets on open water near the camera (strictly shelter-occluded via `shelters.blocksRain`).
3. **Day/night lighting & fog coherence:** Tint splash droplet colors smoothly from `skyState` (`sunColor`, `skyHorizonColor`, `dayFactor`) so droplets sparkle in midday sun and remain naturally muted dark-silver at night (never glowing white!).

---

## 2. Modules to Create / Touch

### Dependencies
- Add `three.quarks` (`^0.18.x`, compatible with `three@0.187.0`) to `package.json`.

### New Files
1. **`src/world/waterSplashVfx.ts`** — imperative `three.quarks` `BatchedRenderer` wrapper + procedural radial soft droplet/mist `CanvasTexture`/`DataTexture`, burst emitter pool (`emitSplash(event)`), cascade spray emitter placement, rain micro-splash emitter, quality-tier particle budget scaling, and deterministic disposal.
2. **`src/world/waterSplashVfx.test.ts`** — unit tests for burst parameter scaling (energy → droplet count/speed/radius), quality-tier budget clamping, day/night color tinting, and clean disposal without WebGL errors.
3. **`tests/water-splashes-rendering.html`** + **`tests/water-splashes-rendering.ts`** + **`scripts/check-water-splashes-rendering.mjs`** — headless WebGL2 check verifying `three.quarks` `BatchedRenderer` compiles cleanly on `three@0.187.0`, emits visible 3D splash droplets on `prop_impact`, fades out cleanly, and disposes with zero texture/geometry leaks.

### Touched Files
- **`src/components/MetsavaikusWorld.tsx`**: Instantiate `WaterSplashVfxSystem`, drain `WaterDisturbanceEvent`s each frame into both `waterSplashVfx.emit(...)` and `soundscape.engine.emitEvent('water.splash', ...)`, update `waterSplashVfx.update(dt, camera, skyState, weather)`, and dispose in `cleanupRuntime()`.

---

## 3. Verification & Acceptance Criteria
- [ ] `npm run lint`, `npm test`, `node scripts/check-water-splashes-rendering.mjs`, `npm run test:rendering`, and `npm run build` all pass cleanly.
- [ ] Live visual check: throw a stone or firewood log into a lake/brook → 3D splash droplets arc into the air simultaneously with the GPU surface ripple and `water.splash` audio; walk/swim in water → foot/stroke spray droplets appear; steep cascades show delicate sunlit spray; night splashes stay dark and natural.
