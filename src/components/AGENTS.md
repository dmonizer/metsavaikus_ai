# UI and world runtime

Read this guide for `src/App.tsx` and `src/components/`. For world objects or physics also read [../world/AGENTS.md](../world/AGENTS.md); for domain rules read [../game/AGENTS.md](../game/AGENTS.md).

## Ownership and data flow

- `App.tsx` owns game phase, packing selection, UI preferences, modal open/close state, toast state, and the latest survival snapshot. It mounts the world (lazy-loaded), renders edge vignettes, and composes screen/HUD components and lazy modal overlays.
- `MetsavaikusWorld.tsx` is an imperative runtime inside a React effect that orchestrates world lifecycle, animation frames, input listeners, and subsystem wiring across focused modules under `src/components/runtime/`:
  - `gpuAndQuality.ts`: GPU tier detection, procedural environment/reflection map, and adaptive quality/DRS controller.
  - `hudBridge.ts`: DOM HUD vitals sync, biome/weather readout, snapshot construction, and throttled minimap redraws.
  - `playerController.ts`: walking/sprinting/swimming locomotion, shelter & floor detection, tent seating, carried-prop updates, and player wading/swimming/plunge water wake emission.
  - `interactionController.ts`: raycast targeting, lazy stream-boulder promotion, deadfall breaking, bog-water focus, E/F/R actions, and dynamic prop physics with sphere-vs-sphere/boulder/static collisions (`object.impact`) and material-classified water-entry splashes (`water.impact.stone`, `water.impact.wood`, `water.impact.metal`, `water.impact.object`).
  - `debugController.ts`: F8 inspector raycasts, telemetry sampling, teleport, and `MetsavaikusDebugApi`.
  - `worldActionsBuilder.ts`: React-facing command bridge implementing `WorldActions`.
- `worldRuntimeContracts.ts` holds type-only contracts (`GamePhase`, `WorldHudRefs`, `WorldSurvivalSnapshot`, `WorldCallbacks`, `WorldActions`) shared between `App.tsx`, HUD components, and the Three.js runtime (re-exported from `MetsavaikusWorld.tsx` for compatibility). Keep `App.tsx` importing only `worldRuntimeContracts.ts` types so Three.js remains isolated in the lazy world chunk.
- Frequent vital/HUD updates write through `WorldHudRefs` with cached values. Snapshots update React less frequently. Keep frame-frequency data out of React state unless required by a UI interaction.
- Initial world readiness waits for terrain and grass to prewarm around the spawn in parallel. Unmount terminates both workers and releases their caches.
- The world effect rebuilds on seed or ref-object identity changes. Its callbacks and mutable preference refs let ordinary UI updates reach the existing world.
- App startup uses the URL seed when valid. An unseeded load and the new-map action each draw a random seed in the range 1000–89999.

## UI entry points

- `TitleScreen.tsx`, `PauseModal.tsx`, `DisplaySettingsControls.tsx`: title screen, pause menu, and shared render-resolution/quality controls.
- `GameplayHud.tsx`: top biome/FPS card, mushroom basket & utility buttons, interaction prompt, tent-seated bar, toast, minimap/compass, and 5-bar vitals stack.
- `SleepingOverlay.tsx`, `WorldErrorOverlay.tsx`: sleeping time-lapse progress bar and recoverable world initialization error dialog.
- `PackingModal.tsx`: starting equipment selection (lazy-loaded).
- `BackpackStatusDrawer.tsx`: inventory and player status/actions (lazy-loaded). It stays the single mounted owner of selection (`selectedKey`), the wheel `ref`, radial pointer selection and the close button, and composes `backpack/BackpackVitals.tsx`, `backpack/BackpackWheel.tsx` and `backpack/BackpackItemDetails.tsx`, which take explicit props. `backpack/backpackWheelModel.ts` holds `WheelSlot`, the wheel geometry constants, sector-path maths and `buildWheelSlots`. Keep the `data-gamepad-wheel-slot` document order and `data-gamepad-primary`/`data-gamepad-backpack` markers intact, because the gamepad menu reads them for L1/R1 cycling and hold actions. Its `App.tsx` lazy chunk imports the named export at the current path.
- `BackpackStatusDrawer.tsx`: inventory and player status/actions (lazy-loaded).
- `SleepAndHearthModals.tsx`: sleep preview/selection and campfire actions (lazy-loaded).
- `FullMapModal.tsx`: expanded navigation map with mouse and controller transforms. The menu reader sends left-stick zoom and right-stick pan only to the active map dialog. `CollapseOverlay.tsx`: collapse presentation (lazy-loaded).
- `SoundscapeDiagnosticsOverlay.tsx`: F9 diagnostics, auditioning, and config reload (lazy-loaded). The overlay keeps `tab`, `ruleFilter`, `selectedSoundId`, `auditionFeedback`, `quotaFeedback`, `configText` and `reloadStatus`, the config `useEffect` and the quota-feedback timeout, and renders `soundscapeDiagnostics/SoundscapeDiagnosticsVoicesTab.tsx`, `...RulesTab.tsx`, `...AcousticsTab.tsx`, `...MixerTab.tsx`, `...ConfigTab.tsx` and `...TestEventControls.tsx` with explicit props. No tab module registers a timer, listener or subscription; keep live polling ownership in the overlay.
- `DebugConsoleOverlay.tsx`, `DebugOverlayHud.tsx`: F8 debug inspector HUD and console (lazy-loaded). The URL flag `perfCapture=1` starts the F8 Perf recorder once on the first eligible gameplay tick. Manual stop or the 30-second gameplay limit prints the report to the console and retains it for Copy in F8. The Perf tab records focused captures during active play with the panel closed, exposes the Bog reflections switch for comparison runs, and exposes Water GPU Simulation toggles, CPU timing (`waterSimMs`) and active 3D splash particle counts, test ripple/obstacle triggers, and the live GPU PIP texture overlay (`waterSimulationDebug.ts`). The overlay (160 lines) owns every `useState`, the tab selection and the spawn/teleport handlers, and renders `debugConsole/DebugConsoleChrome.tsx`, `DebugConsoleSpawnTab.tsx`, `DebugConsoleInspectorTab.tsx`, `DebugConsolePackTab.tsx`, `DebugConsolePerfTab.tsx` with `DebugConsolePerfGraphs.tsx`, `DebugConsoleTimeTab.tsx`, `DebugConsoleVitalsTab.tsx`, `DebugConsoleEventsTab.tsx` and `DebugConsoleMapTab.tsx`; `debugConsole/spawnCatalog.ts` owns `buildSpawnCatalog`. Handlers reach the tabs through explicit props such as `onSpawnEntry`, so keep the rendered markers and handler wiring intact because the gamepad and debug HUD read them.
- `LazyChunkBoundary.tsx`: React error boundary and Suspense fallback for lazy chunks. Module fetch failures offer a page reload so stale tabs can load the current build.
- `ItemArtwork.tsx`: shared item presentation; `LanguageSwitcher.tsx`: language control; `src/index.css`: shared styles.

Landing/physical surface events and continuous audio share `world/surfaceMaterial.ts`; keep the runtime adapter lazy so covered surfaces do not trigger unnecessary terrain sampling.

Inventory commands call `finishInventoryChange` once after mutations, including failed ignition attempts that consume supplies. It refreshes derived burden before publishing the HUD and navigation snapshot. Keep feedback local to each command and finalize batches after the last mutation.

## Invariants and verification

`game/keyboardInput.ts` decides which keys belong to gameplay and cancels their browser defaults (including Firefox quick find). Preserve native controls/text editing, composition, modified browser shortcuts and Escape from pointer lock. The canvas is focusable; gameplay start/resume, canvas clicks and the last overlay closing restore its focus.

Game phases include title, packing, playing, paused, sleeping, collapsing, and collapsed. Modal visibility, pointer lock, movement suppression, and audio suspension must agree across App and the runtime. Inspect both input handlers when changing Escape or pause behavior.

`game/frameTiming.ts` preserves up to 250ms foreground time per render and splits player/prop integration into at most 1/60s steps. Weather, survival, audio and sleep consume the accepted frame time once; jump events are combined across physics steps. Focus/visibility changes reset the wall-clock baseline; paused/collapsed/debug-frozen simulation does not catch up later.

Every world lifecycle addition needs ownership for cleanup: listeners, scheduled frames/timeouts, GPU resources, audio resources, and asynchronous initialization. Preserve restart/unmount behavior and the disposed guard after asset loading. Carried and physically moving props must call `propsCtx.updateInteractivePosition` after movement so local interaction queries remain current.

Use the translation helpers for user-visible strings; see [../i18n/AGENTS.md](../i18n/AGENTS.md). Check lint/build plus applicable domain tests. Browser checks cover specific fixtures; manually verify affected gameplay flows such as restart, modal opening, pointer lock, tent seating, and sleep when they change.

The title entry button stays disabled through world initialization. The runtime reports localized stage identifiers and signals readiness after its first render. Retry and world replacement reset this state. Returning from packing reuses the loaded world.

Paused and collapsed frames refresh the grass draw window from the current camera so viewport changes also update the frozen scene.

The production replay uses the instance debug API to hold forward movement and steer along a seeded route. Each physics step takes its forward direction, bounded heading and speed from the replay input. Window blur clears physical keys independently. Locomotion and collisions own the position throughout each walk. Both interactive Perf captures and measured replay legs install the draw, shader and asynchronous GPU probes in `runtime/replayProbe.ts`. The world tick attaches the complete live diagnostics to its pending frame before the logger resets its windows.

The bog mirror and player view draw consecutively after simulation. When the mirror renders, Three.js has updated the scene’s world matrices for both cameras. Keep transform changes before the first draw. `runtime/renderMainView.ts` scopes reuse to that second draw and restores the scene’s normal update policy afterward.

The title and pause menus open the shared controller settings dialog. App owns persisted settings, menu focus and connection status. The controller settings dropdown can listen for the next button through the menu reader, which consumes that press before normal menu navigation. Touchpad and Options capture distinguishes tap from hold. The runtime reads analog input during active play and routes controller actions through the existing interaction and overlay handlers. Keyboard and gamepad input share player locomotion. D-pad, confirm and back use fixed menu bindings. L1 and R1 cycle the current backpack wheel selection through its existing slot actions. The selected item exposes its primary action to the controller menu, which flashes on tap and activates on a two-second hold. The backpack button and minimap share the hold outline without sending frame-rate updates through React.
