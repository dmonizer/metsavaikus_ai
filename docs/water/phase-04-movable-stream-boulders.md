# Phase 04 — Movable, Kickable & Pickable Stream Boulders

> **Depends on:** Phase 01 (`WaterSimulationController`) & Phase 02 (`StreamObstacleRegistry` with `instanceIndex` and `setActive`)
> **Unlocks:** Phase 05 (thrown/kicked boulders create splashes & dynamically deflect stream flow)
> **Requirements addressed:** R4 (Decision 2-B: carry+kick for `radius <= 0.22 m`, heavy-kick/roll for `0.22 m < radius <= 0.32 m`)

---

## 1. Objective

Make smaller and medium mossy stream boulders physically interactive while keeping **zero idle draw-call overhead** across the 1200×1200 m map:
- **Carry + kick (`radius <= 0.22 m`):** Targetable in streams; press `E` to pick up & carry, `F` to kick or throw.
- **Heavy-kick / roll (`0.22 m < radius <= 0.32 m`):** Too heavy to pick up, but kickable (`F`) with a heavier, shorter low-arc push & roll.
- **Immovable framing rocks (`radius > 0.32 m`):** Stay permanently static in the `InstancedMesh`.
- **Live flow reactivity:** Untouched stream boulders live inside `stream_boulders` `InstancedMesh` (1 draw call). On first pickup or kick, **lazy promotion** hides that instance (zero-scale matrix), deactivates its static `StreamObstacleRegistry` entry, and spawns a matching interactive mossy boulder mesh registered in `propsCtx.dynamicObjects`. As the promoted boulder moves or comes to rest in water, its live position stamps directly into `WaterSimulationController`—immediately clearing its old wake and splitting/deflecting stream flow wherever it lands!

---

## 2. Modules to Create / Touch

### New Files
1. **`src/world/streamBoulderPromotion.ts`** — pure/cohesive lazy-promotion rules & controller (`classifyStreamBoulderMobility`, `StreamBoulderPromoter` owning raycast hover targeting against `stream_boulders` `InstancedMesh` + instance hiding + dynamic prop creation + live obstacle export).
2. **`src/world/streamBoulderPromotion.test.ts`** — unit tests for radius mobility tiers (`carry_kick` / `heavy_kick` / `immovable`), lazy promotion idempotency, obstacle deactivation on pickup, and active promoted obstacle tracking.

### Touched Files
- **`src/world/streamBuilder.ts`**: Retain per-instance boulder transforms (`StreamBoulderInstanceSpec[]`), shared `boulderGeo`/`boulderMat`, and `boulderBatch` ref on `StreamVisualBuildResult` so `StreamBoulderPromoter` can look up and hide exact instances without cloning geometry/materials or altering deterministic RNG order.
- **`src/world/freshwaterMeshes.ts` & `src/world/architectureAndProps.ts` & `src/world/props/propTypes.ts`**: Wire `StreamBoulderPromoter` into `WorldPropsContext` (`queryStreamBoulderTarget`, `promoteStreamBoulder`, `getDynamicWaterObstacles`).
- **`src/components/runtime/interactionController.ts`**: When crosshair raycast hits no regular `InteractiveEntry` and hits a movable `stream_boulders` instance, show localized prompt (`Stream Cobble` / `Mossy Stream Boulder` with `E: Pick up` + `F: Kick` or `F: Push / Roll`) and lazily promote on `E` / `F`!
- **`src/i18n/i18n.ts`**: Add English + Estonian translations for movable stream cobbles/boulders and heavy-roll feedback (`i18n.test.ts` key-parity verified).
- **`src/components/MetsavaikusWorld.tsx`**: Merge `propsCtx.getDynamicWaterObstacles()` (promoted boulders + dynamic fieldstones/logs/crates submerged in water) with `streamObstacles.queryInWindow(...)` before `waterSim.setDynamicObstacles(...)`.

---

## 3. Verification & Acceptance Criteria
- [ ] Unit tests (`streamBoulderPromotion.test.ts`, `i18n.test.ts`, `streamBuilder.test.ts`, `worldResources.test.ts`) pass with zero deterministic RNG changes.
- [ ] GPU check (`tests/water-stream-rendering.ts`): deactivating a promoted boulder clears its wake while re-stamping it at a new position splits flow at the new spot.
- [ ] Live visual check: walk to a brook, aim at a small mossy cobble (`<= 0.22 m`), pick it up (`E`) → old wake disappears; drop/throw it (`F`) elsewhere in the brook → new wake forms; kick a medium boulder (`0.22–0.32 m`) → rolls short distance with heavy splash & deflects flow.
