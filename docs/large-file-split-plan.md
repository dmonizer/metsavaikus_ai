# Split files over 600 lines

Implementation plan against `709bb40` and the local working tree. Each row is a separately assignable task. Work down the groups, one row at a time. The number beside each path counts physical lines in the working copy, including a final unterminated line. Recount when starting, particularly for the locally edited sound definitions. The limit applies to every resulting hand-written file, including tests, documentation, embedded shaders and the standalone demo.

## Recovery checkpoint

The integrated refactor brings 23 of the 51 original hand-written files within the 600-line limit. The remaining 28 rows are open, including the designer, content and standalone demo. The status column counts file rows individually, including the terrain and soundscape test suites. For the next assignment, choose an open row and rerun the inventory against the current working tree.

For seeded or order-sensitive changes, capture the same fixed-input trace before and after the extraction. Check that it exercised the intended path (for example, nonzero stream instances, visible chunk meshes or voice starts), then compare the serialized results.

## Instructions for each task

1. Start in an isolated worktree based on the latest integrated changes. Check the original checkout for unpublished edits to the target. For overlapping edits, defer that row until the current author's version is integrated. Read the root guide and the relevant child guide named there. Locate callers, re-exports, dynamic imports, test fixtures and scripts that read the source path or match its text with `rg`.
2. Run the existing tests on the baseline and record the discovered test count. For a stateful object, list the fields each candidate group reads, writes and disposes. Move a group with its state. Keep shared ownership and invocation order in the existing coordinator. Start with pure functions, static definitions and JSX sections with explicit props.
3. Keep the existing import path and public signature for callers. Import leaf dependencies directly inside the subsystem to avoid cycles through the old entry point. Copy bodies intact on the first pass. Preserve evaluation order, stable IDs, storage keys, object identity, subscriptions and resource cleanup. Use existing subsystem directories. The table names responsibilities, so check for an existing home before adding a file.
4. Aim for 200–450 lines per substantial module, with 600 inclusive as the ceiling. For a row with several extractions, inspect line counts after each move and subdivide the remaining largest responsibility if needed. Avoid padding reductions, arbitrary numbered chunks, duplicating logic and passing an entire controller to helpers.
5. Check the diff for lost branches and accidental behavior changes. Update applicable AGENTS guides with established ownership or moved paths. Run the verification below before committing a small, green batch. Record commit, new paths, counts and checks so another agent can resume from the next row.


## 1. Data, rules and regression suites

| Status | File (baseline lines) | Extraction and local acceptance |
| --- | --- | --- |
| Done | `src/i18n/i18n.ts` (1766) | Move EN_DICT and ET_DICT into separate locale modules, then split each by UI domain as needed. Extract item and mushroom copy. Keep language state, listeners and lookup fallback in one entry point. Compare key sets and exercise language switching. |
| Done | `src/game/itemCatalog.ts` (896) | Separate trait and instance types, ordered item definitions by category, packing/weight operations and inventory/equipment queries. Assemble ITEM_CATALOG in its original order. |
| Done | `src/game/qualityGovernor.ts` (686) | Move profiles and tier/mode parsing together, then hardware detection and initial selection. Keep the sampling history, cooldown and transitions owned by AdaptiveQualityGovernor. |
| Done | `src/game/gameLogic.test.ts` (605) | Move performance, DPR and governor cases with makePerfSample into a sibling test. Keep interaction and inventory cases discoverable. |
| Done | `src/game/survivalEngine.test.ts` (1015) | Group existing cases by survival subsystem, including consumption and sleep. Keep clock, inventory and engine creation isolated per test. Done in `f2f5acf`: `survivalEngine.test.ts` (389) keeps tick, thermoregulation, clothing, soundscape ecology and debug overrides; `survivalConsumption.test.ts` (350) holds hydration, cooking, ignition and burden refresh; `survivalSleep.test.ts` (301) holds sleep caps, tent and sleeping-bag cases. 23 tests before and after with identical names; only the mixed suite header became three subsystem suites. |
| Done | `src/world/terrainMath.test.ts` (873) | Group blueprint generation, terrain sampling and water assertions by dependency. Keep seed setup with each group and check independence when files run concurrently. |
| Done | `src/soundscape/soundscapeEngine.test.ts` (1882) | Extract makeWorld and createTestEngine into a non-test fixture module. Move intact cases into sibling suites for scheduling, playback, reactions, persistence and diagnostics as applicable. Compare test names before and after. |

## 2. Soundscape configuration and runtime

| Status | File (baseline lines) | Extraction and local acceptance |
| --- | --- | --- |
| Done | `src/soundscape/types.ts` (735) | Split authored definitions, condition/trigger types, world/event context and runtime snapshots into type-only modules. Keep type exports available from the current path. |
| Open | `src/config/soundscape/sounds.ts` (1695) | Partition the ordered literal by sound family into typed arrays. Compose SOUNDSCAPE_SOUNDS in the same sequence. Compare serialized definitions, asset references and IDs before and after. |
| Done | `src/soundscape/configSchema.ts` (826) | Separate inheritance/merge, condition validators and section validators. Preserve diagnostic paths, severity, ordering and public normalization result. |
| Done | `src/soundscape/audioBackend.ts` (1179) | Move backend contracts and mock implementation first. Split web asset loading/cache from voice graph and playback operations. Keep AudioContext and disposal owned by the web backend. |
| Done | `src/soundscape/scheduler.ts` (734) | Extract condition time-window handling and pending reaction queue operations. Keep trigger ordering, quota counters and clock advancement in RuleScheduler. |
| Done | `src/soundscape/instanceManager.ts` (1126) | Separate admission/queue decisions, active voice updates and stopped-voice retention. Keep voice IDs, concurrency decisions and backend stop calls coordinated by one manager. |
| Done | `src/soundscape/soundscapeEngine.ts` (1462) | Extract weather history and context preparation, event processing, snapshot/diagnostic assembly and persistence adapters. Keep one engine tick and initialization/disposal path. Verify event and scheduling order. |

## 3. Soundscape designer

| Status | File (baseline lines) | Extraction and local acceptance |
| --- | --- | --- |
| Open | `src/soundscapeDesigner/components/BiomeAndMusicEditors.tsx` (602) | Move BiomeEditor and MusicEditor to sibling components with their current inputs. |
| Open | `src/soundscapeDesigner/components/WorldRuleEditors.tsx` (1659) | Move BusEditor, MaterialEditor, AcousticEditor, DisturbanceEditor, ReactionEditor and EngineAndToolsEditor to dedicated files. Keep shared option lists where their actual consumers can import them. |
| Open | `src/soundscapeDesigner/components/ConditionEditor.tsx` (696) | Extract predicate rows and time-window editing helpers. Keep recursion and node updates in ConditionNodeBlock. Verify nested edits and deletion of empty conditions. |
| Open | `src/soundscapeDesigner/components/SoundEditor.tsx` (1030) | Extract trigger, playback/selection, spatial, quota and concurrency field groups. Keep one selected sound and preserve patch semantics. |
| Open | `src/soundscapeDesigner/simulationContext.ts` (755) | Separate default simulator state, conversion to WorldContext and sensitivity analysis/context patches. |
| Open | `src/soundscapeDesigner/components/LiveSimulatorPanel.tsx` (838) | Extract controls for world inputs and quick events, then monitor tabs. Keep the simulation clock and engine subscription at panel level. |
| Open | `src/soundscapeDesigner/SoundscapeDesignerApp.tsx` (1578) | Move section views, document/config editing and simulator integration incrementally. Retain one source of selection and unsaved draft state. Launch designer, edit a sound, switch sections and exercise live preview. |

## 4. Terrain and world generation

| Status | File (baseline lines) | Extraction and local acceptance |
| --- | --- | --- |
| Done | `src/world/worldBlueprint.ts` (3137) | Extract shared blueprint types and seeded helpers first. Move hill/bog, drainage/stream, settlement/hut and road/track generation in separate commits. Keep original generator call and random draw order in the entry point. Compare serialized output for several fixed seeds to baseline. |
| Done | `src/world/terrainMath.ts` (1064) | Separate noise/terrain evaluation, road/settlement queries and hydrography sampling. Keep active seed/blueprint in one owner shared by all entry points. Check worker and main-thread imports. |
| Done | `src/world/terrainChunkManager.ts` (789) | Extract grid index and LOD geometry/cache operations, then window planning. Keep worker result acceptance, mesh ownership and disposal coordinated by the manager. |
| Done | `src/world/minimapMath.ts` (1331) | Separate heading/projection math, base-map pixels, fog state and rendering. Preserve coordinate transforms and fog persistence format. |
| Done | `src/world/standingWaterShader.ts` (698) | Move optical profiles/presets and vertex/fragment sources out of material construction. Preserve uniform names and exact shader text. |
| Done | `src/world/waterSimulation.ts` (785) | Separate field/height shaders and neutral texture/uniform setup. Keep render-target swapping, capability detection and teardown under one simulation controller. |
| Done | `src/world/streamBuilder.ts` (2015) | Move shader sources, boulder/twig assets, streambed/water mesh construction and instanced decoration batches separately. Keep stream sampling and placement order stable. |

## 5. Vegetation, props and environment

| Status | File (baseline lines) | Extraction and local acceptance |
| --- | --- | --- |
| Done | `src/world/textures/barkAndFoliageTextures.ts` (1471) | Split bark texture creation from foliage card generation, then extract individual texture painters if either group exceeds the cap. Retain canvas sizes and random draws. |
| Done | `src/world/botanicalGeometry.ts` (1693) | Extract tube/trunk primitives, pine geometry, spruce and sapling geometry, and boulder geometry. Preserve scratch-vector ownership and seeded branching. |
| Done | `src/world/vegetation/vegetationChunkBaker.ts` (624) | Extract record baking and quadrant partitioning. Keep instance order, transforms and collider alignment unchanged. Done in `3974b2e`: `vegetationChunkBaker.ts` (479) keeps `bakeVegetationChunk` and re-exports `bakeRecords`/`partitionByQuadrant` from `vegetation/vegetationCellBaking.ts` (230), which holds the layer bake-spec table, quadrant partitioning, slab baking and seeded deadfall-id association. `bakeVegetationChunk` output was byte-identical to the baseline for 4 seeds x 5 chunks before and after. |
| Done | `src/world/foliageFactory.ts` (1930) | Extract instanced layer construction, grass carpet updates, slab upload/culling and dynamic prop/deadfall handling, in that order. Keep shared meshes, caches and disposal with explicit owners. Exercise chunk transitions. |
| Done | `src/world/props/buildingsAndWells.ts` (1242) | Extract road/fence gate layout, fence placement, building construction and wells. Keep generated collider and interaction registration paired with the visual that creates it. Done in `637f79e`: the facade (121) keeps `buildBuildingsAndWells`/`BuildingsSystem` and re-exports `computeFenceRoadGateSpans`; `buildingsAndWells/` holds `fenceLayout.ts` (118), `logHouseBuilder.ts` (345), `splitPoleFence.ts` (241), `houseShell.ts` (478) and `waterWell.ts` (106). `LogHouseOptions` now appears once instead of twice. |
| Done | `src/world/props/campfiresAndTents.ts` (901) | Move createCampfiresSystem and createTentsSystem with their corresponding types into distinct modules. Verify cover, entry and hearth interactions. Done in `24a218f`: the facade (4) re-exports `campfireSystem.ts` (342), `tentSystem.ts` (418) and `environmentQueries.ts` (168), which takes `ctx`/`campfires` as explicit parameters. `campfireTentsSystems.test.ts` (86) pins arity, seeded repeatability, the ten-metre nearest-campfire bound and tent roof/acoustics. |
| Done | `src/world/props/dynamicPropsBuilder.ts` (715) | Extract house lantern placement and related spawn routines by prop family. Preserve registration order and shared physics references. Done in `992451a`: the facade (127) re-exports `houseLanterns.ts` (217), `looseProps.ts` (212), `woodProps.ts` (292) and `spawnRecords.ts` (7); `computeHouseLanternPlacement` and `createDynamicPropsSystem` still resolve from the original path. |
| Done | `src/world/props/mushroomBuilder.ts` (821) | Separate species visuals, placement and interaction registration. Preserve seeded distribution and edible/poisonous IDs. Done in `986691c`: the facade (121) re-exports `mushroomSpeciesGeometries.ts` (348), `mushroomSpeciesMeshes.ts` (208), `mushroomMaterialPalette.ts` (178), `mushroomPlacement.ts` (107) and `mushroomInteractionRegistration.ts` (47); the debug `userData` markers and species edibility mapping moved intact. |
| Done | `src/world/architectureAndProps.ts` (699) | Extract OBB transform/collision helpers, then related construction/registration stages from buildArchitectureAndProps. Keep one composition entry point. `architectureAndProps/` now holds `obbColliderHelpers.ts` (106, owning the scratch `THREE.Matrix4` pair), `dynamicPropsUpdater.ts` (252), `waterBodies.ts` (107), `interactionRegistration.ts` (85) and `bogMist.ts` (57); `buildArchitectureAndProps` stays the single composition entry point and the export block is unchanged. Done in `7249fdd`.
| Done | `src/world/campfireFire.ts` (1088) | Move flame geometry, shader materials and spark/burst simulation into separate files. Preserve log catch/glow timing and GPU cleanup. Split into `campfireFire/flameGeometry.ts` (186), `flameMaterials.ts` (264) and `sparks.ts` (292); the remaining facade keeps the log catch/glow timing. Disposal stayed single-owned: the burst geometry and material moved with `sparks.ts`, so the facade delegates through one `burstSparks.dispose()` call instead of two inline disposals. Done in `251f246`.
| Done | `src/world/weatherAndSky.ts` (1072) | Move sky dome, shafts, stars and precipitation builders out of the system. Keep time progression and weather transitions centralized. Done in the commit after `3974b2e`: `weatherAndSky.ts` (536) keeps the clock, transitions and `dispose`; builders moved to `weather/skyDome.ts` (158), `weather/sunbeamShafts.ts` (118), `weather/starfield.ts` (144), `weather/rainStreaks.ts` (159) and `weather/fireflies.ts` (47). Added `weatherAndSky.test.ts` (286). `npm run test:rendering` passes with sky and rain checks active. |
| Done | `src/world/soundEngine.ts` (1274) | Separate ambient profile calculations, spatial voice scheduling and playback graph setup. Preserve gain scheduling and maximum simultaneous voices. |

## 6. Player runtime and React composition

| Status | File (baseline lines) | Extraction and local acceptance |
| --- | --- | --- |
| Done | `src/components/runtime/worldActionsBuilder.ts` (739) | Separate world action construction from interaction handler construction. Keep sleep session state shared by the same actions. Split into `worldActionsBuilderSessionActions.ts` (196), `...ItemActions.ts` (210), `...WorldStateActions.ts` (191), `...InteractionHandlers.ts` (143) and `...Types.ts` (90). Sleep session state stays single-owned through the injected `deps.setSleepSession`, mutated only in the session actions. Done in `02da0db`.
| Done | `src/components/runtime/interactionController.ts` (909) | Extract action labels and target resolution first, then interaction dispatch by target kind. Preserve raycast precedence, range and prompts. Split into `interactionController/` `interactionControllerLabels.ts` (92), `interactionControllerTargeting.ts` (138), `interactionControllerPrimaryAction.ts` (106), `interactionControllerSecondaryActions.ts` (186), `interactionControllerPropPhysics.ts` (347) and `interactionControllerTypes.ts` (63); the facade (130) re-exports all four label helpers and the `InteractionControllerDeps` type. The label functions are byte-identical to baseline, the raycaster `far` stays 4.2 and each module-level scratch vector is still defined once. Done in `3ae2a42`.
| Done | `src/components/runtime/playerController.ts` (906) | Extract movement/locomotion and carried-object transforms. Preserve frame order, collision scratch buffers and replay input. Split into `playerController/locomotion.ts` (537), `carriedItem.ts` (70) and `collision.ts` (60); the controller keeps `PlayerController`, `computeTentSeatWorldPos`, frame order and replay input. Done in `7882e66`.
| Done | `src/components/runtime/debugController.ts` (1468) | Move API/dependency types, inspection math, performance sampling and command groups out of the controller. Check debug API keys and replay controls. Done in `c599b75`: the facade (189) keeps the `DebugController` class and re-exports `createInitialPerfSample`, `DebugControllerDeps` and `MetsavaikusDebugApi`; `debugController/` holds `debugControllerActions.ts` (405), `debugControllerInstanceApi.ts` (394), `debugControllerInspection.ts` (207), `debugControllerTeleport.ts` (192), `debugControllerTypes.ts` (142) and `debugControllerPerf.ts` (118). |
| Done | `src/components/BackpackStatusDrawer.tsx` (944) | Extract wheel layout/slots, vitals and item details. Keep selection, focus and drawer dismissal at the same mounted level. Done in `482c41b`: the drawer (176) keeps `selectedKey`, the wheel ref, radial selection and dismissal, and composes `backpack/BackpackWheel.tsx` (216), `backpack/BackpackVitals.tsx` (198) and `backpack/BackpackItemDetails.tsx` (366) with explicit props; `backpack/backpackWheelModel.ts` (159) holds the slot model and geometry. Static markup matched the pre-split component on six prop/fixture variants; `data-testid` and `data-gamepad-*` multisets are unchanged. |
| Done | `src/components/SoundscapeDiagnosticsOverlay.tsx` (840) | Move diagnostic tab bodies and test-event controls to sibling components. Keep polling/subscription lifecycle in the overlay. Done in `07409ed`: the overlay (248) keeps all seven state values, its config `useEffect` with the original dependency array and the quota-feedback timeout, and renders six `components/soundscapeDiagnostics/` modules (largest 225) with explicit props. Static markup matched the pre-split component on four fixtures including populated voices; exports and path unchanged. |
| Done | `src/components/DebugConsoleOverlay.tsx` (1594) | Move spawn catalog, graph rendering and individual debug tabs. Preserve command dispatch, keyboard focus and tab state. Extracted to `components/debugConsole/` (chrome, spawn, inspector, pack, perf plus graphs, time, vitals, events, map and `spawnCatalog.ts`); the overlay keeps all thirteen `useState` values, tab selection and the spawn/teleport handlers, and passes handlers to tabs as explicit props such as `onSpawnEntry`. All three original spawn call sites retained. Done in `9c18038`.
| Done | `src/components/MetsavaikusWorld.tsx` (2388) | Work inside the mount effect in small stages. Extract resource/controller creation, listener bindings with matching teardown, then frame stages called in their original order. Keep a single animation-loop owner and current-prop refs. Test mount, play, leave and re-enter for duplicate listeners or loops. Done in `7a22e43`: `MetsavaikusWorld.tsx` (161) keeps the React hooks in their original order (7 `useRef`, 3 `useEffect`), the `MetsavaikusWorld` export and props signature; `world/` holds `metsavaikusWorldFrameScene.ts` (349), `metsavaikusWorldInput.ts` (276), `metsavaikusWorldControllers.ts` (257), `metsavaikusWorldRuntime.ts` (246), `metsavaikusWorldInit.ts` (211), `metsavaikusWorldFrame.ts` (174), `metsavaikusWorldFramePerf.ts` (174), `metsavaikusWorldRuntimeOperations.ts` (151), `metsavaikusWorldFrameSoundscape.ts` (141), `metsavaikusWorldFrameCamera.ts` (134), `metsavaikusWorldResourceSetup.ts` (123), `metsavaikusWorldQualityScene.ts` (93), `metsavaikusWorldFrameRender.ts` (85), `metsavaikusWorldFrameAtmosphere.ts` (84), `metsavaikusWorldFrameState.ts` (81), `metsavaikusWorldTeardown.ts` (67) and `metsavaikusWorldScratch.ts` (3). Teardown disposal order and all 12 input listeners are unchanged. |
| Done | `src/App.tsx` (1134) | Extract persisted setting readers, grouped overlay rendering and phase-specific views. Keep lazy import boundaries, preload timing and world mount identity. Exercise both entry screens and return to menu. Done in `f36cac5`: `App.tsx` (470) keeps the `App` default export, all ten `makeLazyComponent` boundaries and the `LazyMetsavaikusWorld` dynamic import; `app/` holds `useWorldSessionActions.ts` (237), `useWorldCallbacks.ts` (154), `useDisplayPreferences.ts` (115), `appSettings.ts` (83) and `useDebugOverlayState.ts` (77) plus the renderers `GameplayOverlays.tsx` (242), `PhaseViews.tsx` (191) and `DebugOverlays.tsx` (148). The baseline phase-reset effect is split into `useGameplayModals` (runs when phase is not playing) and `useDebugOverlayState` (runs when phase is neither playing nor paused), preserving order and conditions. |

## 7. Documentation and standalone public demo

| Status | File (baseline lines) | Extraction and local acceptance |
| --- | --- | --- |
| Open | `docs/soundscape-spec.md` (627) | Keep the original path as an index. Move complete numbered sections into linked chapters for definitions/config, runtime behavior and operations/verification. Preserve wording and numbering. Search for inbound section-anchor links and update them or retain working anchors. |
| Open | `public/assets/aistudio/index_2b99fa0b.htm` (1874) | Keep this public URL and its import map. Move CSS to a sibling stylesheet. Extract the inline module into sibling ES modules for terrain, villages, interactive props, vegetation, weather and player physics. Keep initialization and animation order in a short entry module. Open the original URL through the production preview and verify controls, scenery and imports. |

## Package-manager files

- `pnpm-lock.yaml` (2775 lines) is a single package-manager input. Keep it intact and list it as an exception in the final inventory.
- `bun.lock` (643 lines) is a single package-manager input. Keep it intact and list it as an exception in the final inventory.

## Verification and closeout

- Run `npm test`, `npm run lint` and `npm run build` for each implementation batch. New test files must match the explicit top-level globs in package.json. Compare discovered test names/counts when moving suites. Update source-reading assertions to follow the implementation and retain the same invariant.
- Use the repository browser scripts for integration checks. Run `npm run test:rendering` for geometry, sky and world lifecycle, `npm run test:water` for water or terrain, `npm run test:audio` for playback and configuration, and `npm run test:keyboard` for focus or input. At final integration run all four plus the full Node suite, lint and build. Record failures or unavailable browsers as outstanding verification.
- For hot-loop changes, use the production walking replay described in the root guide with matching baseline and candidate settings. Inspect frame timing, chunk transitions and allocation regressions. For visual or audible changes exercise the affected scene and listen or inspect the result.
- Rerun the inventory below from the repository root before assigning work and at final integration. It scans tracked and non-ignored untracked UTF-8 text, including extensionless files and dotfiles. Ignored build output, installed dependencies and binary assets are outside the source inventory. Resolve new hand-written entries as additional rows. Completion requires that only documented package-manager exceptions remain, checks pass, and the work is committed.

```sh
python3 - <<'PY'
import os
import pathlib
import subprocess

paths = subprocess.check_output(["git", "ls-files", "-co", "--exclude-standard", "-z"])
for raw in sorted(set(paths.split(b"\0")) - {b""}):
    path = pathlib.Path(os.fsdecode(raw))
    if path.is_symlink() or not path.is_file():
        continue
    data = path.read_bytes()
    if b"\0" in data:
        continue
    try:
        data.decode("utf-8")
    except UnicodeDecodeError:
        continue
    lines = data.count(b"\n") + bool(data and not data.endswith(b"\n"))
    if lines > 600:
        print(f"{lines:5} {path}")
PY
```
