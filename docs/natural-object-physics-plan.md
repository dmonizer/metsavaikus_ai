# Natural Object Physics — Implementation Plan

> [!NOTE]
> **Status: Finalized Architecture & Implementation Plan.** Design decisions are locked in below. Implementation is staged so each milestone lands cleanly behind passing tests, type checks, and production builds. Keep proposals and unimplemented stages clearly distinct from the established architecture in `AGENTS.md`.

---

## 1. Goals & Target Behaviors

Upgrade dynamic props from point-sphere kinematics to physically grounded 3D rigid bodies that respond naturally to shape, weight, contents, surfaces, fire, and water:

- **Campfire logs land emergently:** Thrown firewood collides with the stone ring, crossed base hearth logs, ash bed, and previously thrown logs—bouncing, wedging diagonally, rolling into the coals, or tumbling out of the pit instead of snapping into a scripted slot.
- **Empty vs. full containers feel and fly differently:** A light empty wooden crate leaves the hand fast, catches air drag, tumbles easily, and bounces lightly; a heavy full supply crate throws shorter and lower, costs more exertion to carry and throw, lands with a heavy thud, and can spill its contents if smashed. Players can both loot and store items inside containers and carry them around.
- **Shape-accurate motion:** Logs and drums roll along their cylindrical axes; boxes settle cleanly onto flat faces; fieldstones and stream cobbles bounce irregularly; lanterns tip or right themselves around a weighted base.
- **Full environment interaction:** Movable objects collide with each other, tree trunks, boulders, stream cobbles, wells, signposts, boardwalks, cabin walls/sloped roofs, open/closed doors, tents, and terrain slopes—and react to water depth, buoyancy, and stream currents (wood and empty crates float and drift; stones, drums, and heavy crates sink).
- **Consistent coverage:** All movable world props, lootable/packable supply boxes, pantry items, promoted stream cobbles, broken stump pieces, and items dropped from the backpack participate in the same rigid-body physics system.

---

## 2. Current Baseline & Remaining Gaps

Fixed physics substeps already exist (`MAX_PHYSICS_STEP_SEC = 1 / 60` in `src/game/frameTiming.ts`), and static architecture collisions live in `src/world/spatialPhysics.ts`. The current dynamic prop loop in `src/components/runtime/interactionController/interactionControllerPropPhysics.ts` and `src/components/runtime/playerController/carriedItem.ts` has already implemented sphere-pair collisions, static `circleColliders`, nearby `vegetation.queryNearbyColliders`, `streamBoulderPromotion.ts` cobble promotion, water-entry splashes/disturbances (`src/world/waterInteraction.ts`), and sinking drag for heavy props—leaving six core physics gaps:

1. **Point-sphere approximation & uncoupled spin:** Every dynamic prop moves via `moveSphere` (`src/world/spatialPhysics.ts`) using a single scalar `radius` and flat `onGroundYOffset`. Euler `angVel` is integrated independently of contact normals and torque, so objects can balance on corners or clip/hover on terrain slopes.
2. **Flat throw speed & static indoor containers:** `releaseCarriedItem` (`src/components/runtime/playerController/carriedItem.ts`) applies a flat velocity (`11.5` on `F`, `1.5` on `E`) regardless of `mass`, player fatigue, or aerodynamic drag. Outdoor crates (`src/world/props/dynamicPropsBuilder/looseProps.ts`) have fixed `mass: 1.8` with no contents; indoor pantry/supply crates (`src/world/props/buildingsAndWells/logHouseBuilder.ts`) are static meshes parented to the house `Group` that shrink (`scale.y = 0.72`) when looted and cannot be carried or repacked.
3. **Approximate collider coupling for dynamic props:** `moveSphere` checks `propsCtx.boxColliders` (which preserves yawed `frame` and 3D `obb` slopes), while `circleColliders` and `vegetation.queryNearbyColliders` treat vertical trunks/wells as point spheres at the prop's current `y` rather than full vertical cylinders, and terrain contact samples only scalar height without slope normal or resting face alignment. Campfire stone rings and crossed base hearth logs have no physical colliders.
4. **Scripted campfire log capture:** `throwFirewoodAtCampfire` (`src/world/props/campfiresAndTents/campfireSystem.ts`) solves an exact arc to the pit center; `feedDynamicFirewoodIntoCampfires` hides any moving dynamic firewood log inside a `0.88 m` cylinder and spawns a clamped, nearly flat `FuelLogSlot` in `src/world/campfireFire.ts`.
5. **No Archimedes buoyancy, wave pitch, or stream drift:** `interactionControllerPropPhysics.ts` already triggers water-entry splashes and sinks heavy metal/stone props toward `computeStreamBedFloorY`, but buoyant wood props sit at a flat clamped height (`waterY - min(0.16, radius * 0.45)`) without submerged-volume buoyancy, righting torque, or horizontal stream drift (`getStreamSampleAt`), and land friction/restitution does not vary with `resolveSurfaceMaterial` (`src/world/surfaceMaterial.ts`).
6. **Limited breakage & ground impact triggers:** Ground impact audio only fires when `vel.y < -2.2`. Wooden crates declare `breakable: true` without impact-threshold smashing, and lanterns have no glass shatter / impact extinguish behavior.

---

## 3. Confirmed Architecture & Design Decisions

- [x] **Physics engine:** **Rapier3D** (`@dimforge/rapier3d-compat`, Rust/WASM).
  - Supports boxes, cylinders, capsules, convex hulls, compound shapes, terrain heightfields, continuous collision detection (CCD), sleeping/waking, and contact force events.
  - Bundles inside the lazy-loaded Three.js world chunk (keeping `src/App.tsx` free of physics imports), initializes asynchronously via `startAsyncWorldInit` (`src/world/worldInit.ts` / `src/components/world/metsavaikusWorldInit.ts`) alongside `ComputeEngine.create()`, and works natively in Node/tsx unit tests (`npm test`).
- [x] **Container UX:** **Full pack/store & carry containers.**
  - Indoor pantry/supply boxes detach into world space as carryable, kickable, stackable dynamic containers, unified with outdoor crates.
  - Players can open a container modal to loot *and* pack/store items back into crates/supply boxes; container weight and physics mass/inertia update dynamically whenever contents change.
- [x] **Campfire throw UX:** **Keep quick-throw shortcut + free throwing.**
  - Keep the campfire quick-throw action from the backpack (updating it with natural aim spread and spin so logs bounce, wedge, or settle emergently) alongside carrying and freely throwing physical firewood logs from hand.
- [x] **Breakability scope:** **Breakable wooden crates + shatterable glass lanterns.**
  - Heavy impacts smash wooden crates (spilling contained items + short-lived wood debris) and shatter glass lanterns (extinguishing their point light and flame + emitting glass break audio); water submersion also extinguishes lit lanterns without shattering them.

---

## 4. Subsystem Design Blueprint

### 4.1 Physics World & Rigid-Body Prop Model

Create a dedicated imperative physics subsystem under `src/world/rigidBodyWorld.ts` (split into small focused helpers under `src/world/rigidBodyWorld/` if needed to keep files concise), owned by the world runtime lifecycle and strictly separated from React and rendering.

Extend `InteractiveEntry` (`src/world/props/propTypes.ts`) with a physical descriptor (`physicsSpec` / `bodyHandle`):

- **Collider shapes matching geometry:**
  - Wooden crates & supply boxes → `cuboid` (half-extents matching mesh dimensions).
  - Birch firewood, split firewood, oil drums, water bottles, rolled camp gear → `cylinder` or `capsule` aligned to mesh local axes.
  - Fieldstones & promoted stream cobbles → `convexHull` derived from mesh vertices (with safe sphere/capsule fallback if degenerate).
  - Lanterns → `compound` (weighted metal base collider + upper globe collider, lowered center of mass).
  - Pantry food & dropped backpack items → compact `cuboid` / `capsule` / `cylinder` primitives.
- **Physical material properties:** `emptyMassKg`, `restitution`, `friction`, `dragAreaM2`, `dragCoeff`, `buoyancyVolumeM3`, `angularDamping`, `breakImpulseThreshold`, and `ccdEnabled` (enabled on fast-thrown small objects such as stones, cobbles, and firewood logs).
- **Transform synchronization:** Use quaternions (`mesh.quaternion.copy(...)`) rather than Euler angles for all rigid-body-driven props, keeping `entry.vel` and `entry.angVel` mirrored for existing inspection/audio consumers.
- **Aggressive sleeping:** Configure Rapier linear/angular sleep thresholds so resting props stop consuming CPU and stop calling `updateInteractivePosition` or invalidating light shadows.

### 4.2 Static Environment Collision Bridge

Maintain a single authoritative source of geometry by mirroring existing world colliders into the Rapier world rather than duplicating layout math:

- **Terrain heightfields:** Because the playable world spans `4800 × 4800 m` (`WORLD_SIZE = 4800` in `src/world/terrainRelief.ts`), stream local heightfield tiles (e.g., `16 × 16 m` cells sampled from `computeStreamBedFloorY(x, z, getTerrainHeight(x, z))`) only around awake rigid bodies and the player, evicting tiles when no awake body remains nearby.
- **Floors & boardwalks:** Mirror `shelters.footprints` floor heights (`src/world/shelterGeometry.ts`) and oriented `boardwalkZones` (`src/world/props/propTypes.ts`) planks as thin static cuboids.
- **Buildings, roofs, doors & tents:** Mirror `propsCtx.boxColliders` (`src/world/spatialPhysics.ts`, preserving both yaw-rotated `frame` boxes and 3D `obb` sloped roofs/gables). Sync collider enable/disable when doors toggle (`src/world/props/buildingsAndWells/logHouseBuilder.ts`), and add/remove colliders when player tents are pitched or packed (`src/world/props/campfiresAndTents/tentSystem.ts`).
- **Trees, boulders, wells & signposts:** Mirror `propsCtx.circleColliders` as tall static vertical cylinders, and dynamically attach/detach nearby `vegetation.queryNearbyColliders` trunks/boulders and unpromoted `streamBoulderPromoter` cobbles around awake rigid bodies (promoting cobbles on energetic dynamic hits just as `interactionControllerPropPhysics.ts` does today).
- **Campfire pits:** Add static colliders for the 9 perimeter stones and the 4 permanent crossed base hearth logs inside `buildCampfirePit` (`src/world/props/campfiresAndTents/campfireSystem.ts`).

### 4.3 Variable Mass, Packable Containers & Throwing ("Empty vs. Full Box")

1. **Unify crates & supply boxes into world-space containers:**
   - Detach indoor pantry crates and old supply boxes (`src/world/props/buildingsAndWells/logHouseBuilder.ts`) from the building `Group` into world space so they can be carried outdoors, kicked, stacked, and thrown.
   - Track live container contents (`contents: Array<{ itemId: ItemId; qty: number }>`, capacity/slot metadata) and recompute total mass using `ITEM_CATALOG[itemId].weightKg` (`src/game/itemCatalog/`):
     - `totalMass = emptyMassKg + sum(item.weightKg * qty)`
     - Recompute rigid-body mass/inertia whenever items are looted or stored.
   - Replace the `crateMesh.scale.y = 0.72` looted visual hack with a lid/interior fill visual state so physical box bounds remain constant.
2. **Container Pack/Store & Loot UI:**
   - Wire a container interaction flow (`onOpenContainer` in `WorldInteractionHandlers`, bridged through `WorldActions` / `App.tsx` / React `ContainerModal` without leaking physics imports into React) allowing one-click "Loot All", individual transfer from container → backpack, and packing items from backpack → container.
   - **TODO — Drop from backpack into world:** Dropping an item from the backpack (UI/gamepad action) removes it from inventory and spawns it as an active physical rigid body right next to / slightly in front of the player (`spawnCatalogItemPickup` / `spawnFirewoodLog`, placed clear of walls/colliders so it settles cleanly on the ground and remains pickupable/kickable). *(Implemented in Stage 2.)*
3. **Biomechanical throw & aerodynamic drag:**
   - Replace the constant `throwImpulse = 11.5` in `releaseCarriedItem` (`src/components/runtime/playerController/carriedItem.ts`) and `interactionControllerSecondaryActions.ts` with an energy-and-hand-speed-capped launch:
     - `launchSpeed = min(vMaxHand, sqrt(2 * availableThrowEnergy / totalMass))`
     - Scale `availableThrowEnergy` with `survival.physicalTiredness` / `survival.energy`.
     - Add subtle natural spin from grip offset + look angular velocity.
   - Apply quadratic aerodynamic drag per physics substep:
     - `F_drag = -0.5 * rhoAir * Cd * A * |v| * v`
     - Because drag deceleration scales with `A / mass`, an empty crate (large `A`, low `mass`) launches fast, visibly slows in mid-air, tumbles, and bounces lightly; a full crate (same `A`, high `mass`) launches slower, arcs shorter, resists air drag, and hits hard.
4. **Carry weight & off-center kicks:**
   - Feed carried prop mass into `PlayerController` movement speed (`src/game/playerMovementSpeed.ts`) and `survivalEngine` exertion.
   - Apply kicks (`F`) in `interactionControllerSecondaryActions.ts` as an impulse at the actual raycast contact point so high kicks tip drums/crates over instead of translating them uniformly.

### 4.4 Campfire Log Physics & Heat-Driven Ignition

Decouple physical landing from visual burning:

1. **No instant cylinder capture:** Remove the immediate `0.88 m` cylinder teleport/hide inside `feedDynamicFirewoodIntoCampfires` (`src/world/props/campfiresAndTents/campfireSystem.ts`). Let thrown firewood remain a real rigid body as it strikes the stone ring, hearth logs, ash bed, and other fuel logs.
2. **Keep quick-throw + free throw:** Retain the `F` quick-throw shortcut on campfires (`onThrowFirewoodAtCampfire`) with natural aim spread and random spin so logs bounce, wedge, or settle emergently, alongside carrying and throwing physical world logs manually.
3. **Heat-zone ignition & burning handoff:**
   - Track heat accumulation for wooden rigid bodies inside or resting near a lit campfire's ember bed (`r <= ~0.65 m`, `y <= cf.y + 0.45 m`).
   - Emit spark bursts (`fire.triggerSparkBurst`) scaled by the actual contact impulse when a log hits the ember bed or burning hearth logs.
   - Once a log settles inside the pit (or reaches ignition temperature), hand off its **exact final world position and quaternion** to the burning log shader + flame cluster (`src/world/campfireFire.ts`) while keeping or shrinking its collider until burned down.
   - Logs that bounce out of the stone ring stay pickupable/carryable on the ground instead of vanishing.

### 4.5 Water Buoyancy, Stream Drift, Surface Material & Breakability

For any awake rigid body overlapping water (`getWaterSurfaceAt` in `src/world/terrainMath.ts`):

- **Buoyancy & stream drift:** Estimate submerged volume fraction from vertical bounds vs. `waterY`, apply upward buoyancy (`rhoWater * submergedVolume * g`), righting torque (keeping weighted lanterns upright until swamped, floating logs horizontally), strong water linear/angular drag, and horizontal stream flow force from `getStreamSampleAt` (floating wood and empty crates drift downstream while stones, drums, and heavy full crates sink to `computeStreamBedFloorY`).
- **Water impact & lantern extinguishing:** Preserve/route water-entry splashes (`WaterDisturbanceQueue`, `onWaterImpulse`, `resolveWaterImpactEventType`) through rigid-body immersion transitions, and extinguish submerged lit lanterns.
- **Surface-material coupling:** Map `resolveSurfaceMaterial` (`src/world/surfaceMaterial.ts`) to ground contact friction and restitution (high damping / low bounce in `mud` and `forest_floor`; crisper clatter and roll on `wooden_boardwalk`, `wooden_floor`, and `gravel`).
- **Breakable crates & shatterable glass lanterns:** When a contact impulse exceeds `breakImpulseThreshold`, smash wooden crates (spilling contained items as physical rigid bodies + capped wood chip debris, emitting `object.break`) and shatter glass lanterns (extinguishing their point light/flame, swapping to a broken frame or removing intact globe, emitting glass break audio).

### 4.6 Complete Movable Object Coverage & Audio Wiring

| Object Class | Source | Shape | Key Physical Behaviors |
| --- | --- | --- | --- |
| Outdoor wooden crates | `dynamicPropsBuilder/looseProps.ts` | Cuboid | Carryable, stackable, packable/lootable, empty/full mass, floats when empty, breakable |
| Indoor supply / pantry boxes | `buildingsAndWells/logHouseBuilder.ts` | Cuboid | Detached to world space; packable/lootable; heavy when full, light when empty, breakable |
| Oil drums | `dynamicPropsBuilder/looseProps.ts` | Cylinder | Heavy, kickable/rollable on rim or side, sinks in deep water, metallic clangs |
| Lanterns | `dynamicPropsBuilder/houseLanterns.ts` | Compound | Weighted base, carryable, extinguishes in water, glass shatters on hard impact |
| Birch & split firewood logs | `dynamicPropsBuilder/woodProps.ts` | Cylinder / Capsule | Roll on slopes, stack/wedge in campfires, float and drift in streams, pickupable |
| Fieldstones & promoted cobbles | `looseProps.ts`, `streamBoulderPromotion.ts` | Convex hull | Dense, long flat throw arc, sinks in water, bounces off trees/walls |
| Pantry food & dropped items | `pantry.ts`, `looseProps.ts` | Small cuboid / capsule | Detached/pickupable, kickable, droppable from backpack |
| Shattered wood debris | `dynamicPropsBuilder/woodProps.ts` | Small cuboids | Capped, short-lived rigid-body debris from broken stumps or smashed crates |

**Audio integration:** Drive `InteractionController.emitPhysicalOutcome` (`object.impact`, `object.break`) from Rapier contact force events (filtered by minimum impulse + per-body cooldown), passing both the prop's `materialType` and the struck surface material (`surfaceMaterial.ts` or the other body's material) plus mass-scaled intensity.

---

## 5. Invariants, Performance & Verification

- **Sleeping & shadow hygiene:** Only awake rigid bodies may call `propsCtx.updateInteractivePosition(obj)` and `propsCtx.invalidateLightShadows()`. Resting props must have zero per-frame transform/shadow cost.
- **Active body budget:** Cap transient debris (e.g., wood chips) and stream terrain heightfields + vegetation/cobble static colliders only within a small radius around the player and awake bodies so physics stays within a ~1–2 ms/frame budget.
- **Lifecycle & isolation:** Keep all `@dimforge/rapier3d-compat` imports out of `src/App.tsx` and React components. Guarantee idempotent WASM/world initialization and teardown on restart, unmount, or failed async init in `src/world/worldInit.ts` and `metsavaikusWorldTeardown.ts`.
- **Determinism:** Step physics strictly with `frameTiming.ts` substeps (`<= 1/60s`) and seeded RNG for initial placement/scatter so `npm run perf:run` replays remain comparable.
- **Verification plan:**
  - Node/tsx tests (`npm test`): rigid-body gravity/settling on slopes, box/roof containment inside rotated huts, container mass update on loot/pack, throw distance comparison (empty vs. full crate vs. stone), campfire stone-ring collision & settling, buoyancy float vs. sink.
  - Type check & bundle check: `npm run lint` and `npm run build` (confirming Rapier WASM asset bundling in `vite.config.ts`).
  - Performance regression check: `npm run perf:run` and `npm run --silent perf:compare` logged in `docs/perf-ledger.md`.
  - Runtime browser checks: `npm run test:rendering`, `npm run test:water`, `npm run test:audio`, plus manual playtest for carrying/throwing/kicking/packing crates, throwing logs at campfires, smashing crates/lanterns, and dropping items in streams.

---

## 6. Phased Implementation Roadmap

### Stage 1 — Physics Core & World Bridge *(Implemented)*
- **Status:** `[x]` Complete on branch `natural-object-physics`.
- **Scope:** Install `@dimforge/rapier3d-compat` (WASM init + deterministic disposal), build `src/world/rigidBodyWorld.ts` (and modular helpers), bridge `boxColliders` (with live door/tent sync), `circleColliders`, local terrain heightfields, shelter floors, boardwalks, and nearby vegetation/stream-cobble colliders. Migrate existing `dynamicObjects` from `moveSphere` to rigid bodies with matched shapes, quaternion sync, surface-aware rolling resistance, and sleeping.
- **Primary files:** `package.json`, `vite.config.ts`, `src/world/worldInit.ts`, `src/components/world/metsavaikusWorldInit.ts`, `src/components/world/metsavaikusWorldTeardown.ts`, `src/world/rigidBodyWorld.ts`, `src/world/rigidBodyWorld/*`, `src/world/architectureAndProps.ts`, `src/world/props/propTypes.ts`, `src/world/props/dynamicPropsBuilder/*.ts`, `src/world/streamBoulderPromotion.ts`, `src/components/runtime/interactionController/interactionControllerPropPhysics.ts`.
- **Exit criteria:** Existing crates, barrels, stones, cobbles, lanterns, and logs tumble, collide with walls/roofs/doors/tents/trees/each other, settle flush on slopes, and go to sleep cleanly; `npm test`, `npm run lint`, and `npm run build` pass.

### Stage 2 — Variable Mass, Packable Containers & Throwing *(Implemented)*
- **Status:** `[x]` Complete on branch `natural-object-physics`.
- **Completed:**
  - [x] **Drop from pack into world:** Items and bottles dropped from the backpack spawn next to the player as live rigid-body pickups (placed safely clear of walls/colliders, preserving bottle water volume/quality/temperature).
  - [x] **Variable mass & throwing:** Energy-limited biomechanical throws (`throwPhysics.ts`), quadratic aerodynamic drag, dynamic Rapier mass recomputation, carried-object weight burden & spring-damped holding, off-center raycast point kicks (`applyImpulseAtPoint`).
  - [x] **World-space packable containers:** Detached indoor pantry/supply boxes and pantry food into world space, unified crates with `containerState.ts` + `ContainerModal.tsx` (loot, store, loot all, carry crate) and live mass/inertia + visual lid updates.
- **Primary files:** `src/game/containerState.ts`, `src/game/throwPhysics.ts`, `src/world/props/containerVisuals.ts`, `src/world/props/buildingsAndWells/logHouseBuilder.ts`, `src/world/pantry.ts`, `src/world/props/dynamicPropsBuilder/looseProps.ts`, `src/components/ContainerModal.tsx`, `src/components/runtime/playerController/carriedItem.ts`, `src/components/runtime/interactionController/*.ts`, `src/components/runtime/worldActionsBuilder/*.ts`, `src/game/survivalVitals.ts`.
- **Exit criteria:** Full vs. empty boxes visibly differ in throw speed, arc, distance, air deceleration, bounce, and carry feel; indoor supply boxes can be looted, packed with items, carried outside, and thrown; items dropped from the pack spawn physically beside the player.

### Stage 3 — Campfire Physical Landing & Heat Ignition *(Implemented)*
- **Status:** `[x]` Complete on branch `natural-object-physics`.
- **Completed:**
  - [x] Added stone-ring (`9` stones) and crossed hearth base-log static colliders per campfire in `staticBridge.ts`.
  - [x] Replaced instant `0.88 m` cylinder capture with heat-driven dwell ignition inside `campfireHeatIgnition.ts` + `campfireSystem.ts`; fast passing/ricocheting logs rebound physically, and settled logs in lit coals hand off their exact resting position & quaternion to `campfireFire.ts` while impulse impacts trigger scaled spark bursts.
  - [x] Preserved `F` quick-throw shortcut (`throwFirewoodAtCampfire`) with stone-clearing arc and random spin alongside free carry/throw.
- **Primary files:** `src/world/props/campfiresAndTents/campfireHeatIgnition.ts`, `src/world/props/campfiresAndTents/campfireSystem.ts`, `src/world/campfireFire.ts`, `src/world/rigidBodyWorld/staticBridge.ts`, `src/components/runtime/interactionController/interactionControllerPropPhysics.ts`.
- **Exit criteria:** Repeatedly throwing logs into a campfire produces varied physical resting poses, occasional rebounds off stones, impulse-scaled sparks, and reliable ignition when resting in the coals.

### Stage 4 — Water Buoyancy, Breakability & Contact Audio *(Implemented)*
- **Status:** `[x]` Complete on branch `natural-object-physics`.
- **Completed:**
  - [x] Implemented submerged-fraction Archimedes buoyancy, equilibrium bobbing, angular righting torque, and downstream drift along `getStreamSampleAt` inside `waterInteraction.ts` + `propEffects.ts` (wood logs and empty crates float and drift downstream; heavy full crates `>= 8 kg`, stones, barrels, and lanterns sink onto stream/lake beds).
  - [x] Extinguished submerged lit lanterns via `onWaterSubmerge` and coupled `resolveSurfaceMaterial` (`wooden_boardwalk`, `wooden_floor`, `gravel`, `mud`, `forest_floor`) into static ground rolling damping & contact audio events (`staticBridge.ts`, `propBodies.ts`).
  - [x] Added impact-threshold breakability (`propBreakage.ts`, `containerVisuals.ts`, `houseLanterns.ts`) spilling crate stacks/bottles as loose rigid bodies + wood splinters and shattering lantern globes while extinguishing their point lights and emitting `object.break` audio events.
- **Primary files:** `src/world/rigidBodyWorld/propEffects.ts`, `src/world/rigidBodyWorld/staticBridge.ts`, `src/world/rigidBodyWorld/propBodies.ts`, `src/world/waterInteraction.ts`, `src/world/props/containerVisuals.ts`, `src/world/props/dynamicPropsBuilder/houseLanterns.ts`, `src/components/runtime/interactionController/propBreakage.ts`.
- **Exit criteria:** Logs and empty crates float and drift down streams while stones, drums, and full crates sink; hard impacts break crates/lanterns and produce material- and impulse-appropriate audio; `perf:compare` shows no regression during idle exploration.
