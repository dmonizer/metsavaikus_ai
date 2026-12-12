# Metsavaikus — Map & Compass Navigation Specification (Phased Roadmap)

## 1. Objective & Mode Separation

Introduce realistic Estonian wilderness map-and-compass navigation (`nav_training` and `'realistic'` HUD/map UI) **without altering or degrading the existing `'arcade'` exploring UI**. Both UI styles stay switchable live at any time from the F8 Debug Console (`DebugConsoleMapTab.tsx`), allowing incremental testing of every phase side-by-side against the current arcade minimap/map behavior.

---

## 2. Phase Overview

| Phase | Scope | User-Visible Deliverable |
|---|---|---|
| **Phase 1** | Switchable Compass/Map UI + F8 Toggle | Toggle `'arcade'` vs `'realistic'` navigation UI live from F8; swap circular GPS minimap for the clean handheld compass UI shell while preserving arcade mode untouched |
| **Phase 2** | Realistic Paper Map Mode | Pre-printed no-GPS full topo sheet (`500 m` grid, scale bar, legend, declination diagram, map rotation, manual pencil marks/lines) |
| **Phase 3** | Handheld Baseplate & Map Plotting | Full interactive Silva baseplate overlay on `FullMapModal` + damped magnetic needle, manually rotated bezel (*"Red in the Shed"*), RMB sighting, and Estonian declination (`+8.5° E`) |
| **Phase 4** | Distance Estimation & Pace Beads | Ground double-pace counter, `100 m` calibration posts, tactile ranger pace-beads HUD widget, and map ruler distance scale |
| **Phase 5** | Orienteering Props, Course & Debrief | Orange-and-white control prism props (+ decoys), deterministic 5-leg training course with Easy / Easy+ / Manual map-marking difficulty levels, and post-leg GPS breadcrumb debrief overlay |
| **Phase 6** | Handedness Prompt & Subtle Stride Drift | Initial *"Right-handed or left-handed?"* question + subtle distance-coupled circular stride veering (`R ≈ 476 m`) integrated into walking & debrief |

---

## 3. Detailed Phase Breakdown

### Phase 1 — Switchable Compass/Map UI & F8 Dialog Control
Goal: Establish the dual-UI boundary cleanly so `'arcade'` remains the unchanged default while `'realistic'` can be toggled live during any session.

- **Shared Setting (`navigationUiStyle: 'arcade' | 'realistic'`)**:
  - Add `navigationUiStyle` (default `'arcade'`) to `DebugSnapshot` / `DebugActions` (`src/game/debugTypes.ts`) and runtime state (`metsavaikusWorldRuntime.ts`, forwarded through `HudBridge` snapshots to `GameplayHud.tsx` and `FullMapModal.tsx`).
  - Persist optionally via `appSettings.ts` (`readStoredValue`/`storeValue`) while letting F8 toggle it immediately at runtime.
- **F8 Debug Console Toggle (`src/components/debugConsole/DebugConsoleMapTab.tsx`)**:
  - Inside the existing **Fog-of-War & Cartography** card, add a crisp toggle/segmented control:
    - `Navigation UI: Arcade (GPS)` vs `Realistic (Map & Compass)` (`data-testid="nav-ui-style-toggle"`).
- **Arcade vs Realistic UI Shell**:
  - **When `'arcade'`**: Zero change to existing [minimapView.ts](file:///home/nimda/Development/metsavaikus_ai/src/world/minimapMath/minimapView.ts), [compassRing.ts](file:///home/nimda/Development/metsavaikus_ai/src/world/minimapMath/compassRing.ts), `FullMapModal.tsx`, `FogOfWarMap`, or rim navigation pin arrow.
  - **When `'realistic'`**:
    - Hide the live terrain minimap canvas (`minimapView.ts`) and pin rim arrow in `GameplayHud.tsx`; show the clean handheld compass bezel/needle shell instead (initially reading current heading smoothly while rotating bezel & baseplate controls arrive in Phase 3).
    - Keep `FullMapModal.tsx` accessible (`M` / button) with a visible banner indicator showing `Realistic Map UI` and respecting `getNavigationMode` (`none`, `compass`, `map`, `both`).

---

### Phase 2 — Realistic Paper Map Mode (No Live GPS)
Goal: Make the full paper map behave like an actual printed Estonian topographic sheet when `'realistic'` is selected.

| Map Behavior | `'arcade'` (Default) | `'realistic'` (Phase 2+) |
|---|---|---|
| Live player position dot | Drawn continuously | **Hidden** |
| Live heading cone/arrow | Drawn from `playerYaw` | **Hidden** |
| Fog-of-war auto-reveal | Updates live from player GPS | **Static full pre-printed topo sheet** |
| User pins (`MapPin`) | Active pin draws minimap rim arrow | Manual **pencil marks** (`Estimated Pos`, reference notes) + straight pencil bearing lines only |

- **Cartographic Sheet Layer (`src/world/minimapMath/navMapSheet.ts`)**:
  - `500 m` North–South / East–West coordinate grid lines (`A–J`, `1–10` edge labels) plus optional `100 m` edge sub-ticks.
  - Dynamic screen-accurate **metric scale bar** (`0 — 100 — 250 — 500 m`) synchronized with zoom in `computeFullMapViewport`.
  - Compact marginalia: True North arrow, printed **Magnetic Declination diagram** (`+8.5° E`), and symbol legend (`6 m` contours, roads/trails, dashed boardwalks, wet-area/marsh symbols, lakes/streams, huts).
- **Orienting the Map**:
  - Add paper sheet rotation (`Q`/`E` or drag handle inside `FullMapModal.tsx` when `'realistic'` is active, plus a quick *"Reset North Up"* button) so the learner can rotate the sheet to match surrounding terrain.
- **Pencil Annotation Tools**:
  - Place/erase `"Estimated Position"` circle/cross mark and click-drag straight pencil lines between landmarks/bearings (stored separately from arcade GPS navigation pins or flagged without HUD directional arrows).

---

### Phase 3 — Handheld Baseplate Compass & On-Map Azimuth Plotting
Goal: Turn both the HUD compass widget and the full map compass tool into interactive Silva-style navigation instruments.

- **Handheld Compass HUD (`src/components/navTraining/HudCompassWidget.tsx`)**:
  - Fixed transparent **baseplate + direction-of-travel arrow** aligned to player facing (`playerYaw`).
  - Manually **rotatable `0°–360°` bezel ring** (`2°` tick marks + luminous **"Orienting Shed"** at `0°`), controlled via bezel keys (`[`/`]` or mousewheel over compass / controller bumpers) or populated automatically from the map baseplate tool.
  - **2nd-Order Damped Magnetic Needle** (`omega ≈ 9 rad/s`, `zeta ≈ 0.55`): smoothly tracks Magnetic North (`-Z` shifted by active declination `+8.5° E` when enabled, or `0°` when practicing pure grid bearings), with subtle gait sway while moving and crisp settling when standing.
  - **RMB Sighting Mode**: Holding RMB raises the compass to eye-level sighting view, cutting gait sway by `80%` and showing a crisp sighting hairline to shoot accurate bearings/back-bearings off distant ridges, shorelines, or huts.
  - **Declination & Numeric Readout Controls**: Expose optional toggles in F8 (`Declination: 0° / +8.5° E` and `Show Numeric Bezel Degrees`) so learners can practice pure *"Red in the Shed"* reading without numeric cheats.
- **Interactive On-Map Baseplate Overlay (`src/components/fullMap/MapBaseplateOverlay.tsx`)**:
  - Draggable, rotatable transparent ruler + azimuth bezel layered inside `FullMapModal`:
    1. Align straightedge from Point A to Point B on the map (reading straight-line distance in metres along the ruler edge).
    2. Rotate the transparent housing so its meridian lines align with the map's North–South grid lines (applying declination offset automatically or prompting manual adjustment).
    3. Click *"Transfer to Compass"* to lock that exact azimuth onto the HUD handheld bezel.

---

### Phase 4 — Distance Estimation & Ranger Pace Beads
Goal: Replace HUD distance guesswork with realistic terrain-aware pacing.

- **Double-Pace Tracker (`PaceTracker` in `src/game/` + `locomotion.ts`)**:
  - Increments every two grounded footsteps (left+right stride cycle), pausing during swimming or free-fall.
  - Works seamlessly with Metsavaikus's existing slope, boardwalk, road, mud, and bog speed scaling (`getGroundMovementSpeedMps`).
- **Ranger Pace-Beads HUD Widget**:
  - Subtle vertical/compact bead string beside the compass in `'realistic'` mode (`9` lower `100 m` beads + upper kilometer beads, or live double-pace counter since reset):
    - Supports **Manual mode** (player counts paces mentally and clicks/taps a bead every `100 m`) and **Assisted mode** (displays current double-paces since last reset, e.g., `47 dp`).
    - Dedicated reset shortcut (`Reset Pace Counter`) for segment-by-segment dead reckoning.
- **`100 m` Calibration Posts**:
  - Deterministic `0 m` and `100 m` painted wooden stakes along a flat straight trail near spawn so learners can walk the calibration stretch and discover their personal double-pace count per `100 m` (`~62–68 dp` flat vs heavier forest/uphill counts).

---

### Phase 5 — Orienteering World Props, 5-Leg Course & Post-Leg Debrief
Goal: Wrap the tools into a structured, self-paced learning scenario with ground-truth feedback after each leg.

- **World Props (`src/world/props/navigationProps.ts`)**:
  - **Orienteering Control Prism**: Standard orange-and-white triangular prism on a `1.1 m` wooden stake with control code plate (`Control #31`, etc.) and interactive punch prompt (`E`).
  - **Decoy Controls**: Placed on plausible nearby wrong terrain features (adjacent knoll, wrong stream bend) in later legs to reward careful contour/pace verification.
- **5-Leg Curriculum (`src/game/navigationCourseGenerator.ts`)**:
  - Dedicated scenario launch from `TitleScreen.tsx` (`Learn Navigation` preset: pre-equips `paper_map` + `compass`, sets `'realistic'` navigation UI automatically, and pauses hunger/thirst/hypothermia drain during lessons):
    1. **Orient & Read (`180 m`)**: Orient rotated paper map to nearby trail junction, slope, and water; reach control without GPS.
    2. **Red in the Shed (`300 m`)**: Measure azimuth on map, transfer to handheld bezel, sight distant trees, and locate shoreline control.
    3. **Pace & Catching Feature (`440 m`)**: Navigate dense spruce woods using calibrated pacing + deliberate aim-off toward a stream bend handrail.
    4. **Box the Bog (`380 m`)**: Detour around an impassable wet bog margin under overcast sky using `90°` turns + equal pace counts (`+8.5°` Estonian declination active).
    5. **Lost & Resection (`520 m`)**: Unknown start in mist; take back-bearings to two visible landmarks, intersect pencil lines on the map to pinpoint location, then navigate to final finish hut.
- **3 Difficulty Levels for Map Markings**:
  - **Easy (`'easy'`)**: Classic IOF magenta orienteering overprint showing Start `△`, all numbered control circles (`①`–`⑤` / `◎` finish), and trimmed leg lines (omitting Leg 5 start when active since it is unknown start; decoys never marked).
  - **Easy+ (`'easy_plus'`)**: Current-leg circle and start/target line only (Start `△` omitted on Leg 5).
  - **Manual (`'manual'`)**: Blank unmarked paper sheet — player plots target coordinates (`targetGridRef`) and back-bearings using pencil & tabletop compass.
- **Post-Leg GPS Breadcrumb Debrief**:
  - Record player coordinates every `2 m` silently while hiding all GPS output during the leg.
  - On punching the target control (or selecting *"Check Position / End Leg"*), open the debrief view inside `FullMapModal` comparing **planned straight bearing** vs **actual GPS breadcrumb trail**, plus `Route efficiency (%)`, `Max lateral drift (m)`, `Mean bearing error (°)`, and `Wrong Decoys` / elapsed time.

---

### Phase 6 — Handedness Prompt & Subtle Biomechanical Stride Drift
Goal: Add the authentic blind-walking circular veering biomechanic last, once all map/compass UI, pacing, and debrief visualization tools are proven solid.

- **Initial Question (`"Right-handed or left-handed?"`)**:
  - Shown on the navigation training briefing card (and exposed as an F8 debug override `Dominant Hand: Right | Left | Off` for testing):
    - *"Right-handed or left-handed?"* / *"Kas oled parema- või vasakukäeline?"*
    - Stored in settings alongside scenario preferences.
- **Subtle Circular Stride Veering (`computeStrideVeerDeltaYaw` in `src/game/` + `locomotion.ts`)**:
  - **Sign convention**:
    - `'right'` (dominant right leg takes slightly longer strides) → subtle net **leftward / counter-clockwise** yaw bias (`+yaw`).
    - `'left'` (dominant left leg takes slightly longer strides) → subtle net **rightward / clockwise** yaw bias (`-yaw`).
  - **Calibration**:
    - Reference curvature `baseCurvatureRadPerM = 0.0021 rad/m` (`~0.12°/m`, circle radius `R ≈ 476 m`, `~22°` drift over `180 m`, full circle `~2,992 m`).
    - Modulated gently by stride phase `(1 + 0.35 * sin(stridePhase))` tied to ground travel distance `ds`, so peak per-frame change at sprint (`~0.014°/frame` at 60 FPS) stays completely smooth and imperceptible while moving, never pulling the camera while stationary.
  - **Terrain Scaling**:
    - Roads / trails / boardwalks: `0.02×` (nearly absent drift on even footing and visible corridors).
    - Forest / open grass: `1.0×`, with at most `+0.1×` from slope.
    - Deep bog / wet mud / steep side-slope: `1.15×–1.25×`.
    - Active guards: disabled when `noClip`, `seatedTent`, `uiModalOpen`, or stationary; does not override mouse/gamepad look input.
- **Debrief Integration**:
  - Highlight blind drift segments on the Phase 5 breadcrumb debrief (e.g., *"Right-handed stride drift curved your unchecked forest stretch ~26 m left — pick intermediate trees ahead along your compass line every 40–60 m"*).

---

## 4. Verification Plan per Phase

- **Phase 1**: Verify `navigationUiStyle` toggles seamlessly between `'arcade'` and `'realistic'` via F8 (`DebugConsoleMapTab.tsx`), preserving all existing minimap/full-map tests in `'arcade'` mode.
- **Phase 2–3**: Unit-test map viewport grid/scale/rotation math, baseplate azimuth plotting (`A → B` + grid meridian alignment + declination), and damped compass needle convergence.
- **Phase 4–5**: Unit-test `PaceTracker` distance/slope step counting, deterministic multi-seed 5-leg course placement (dry valid controls + Leg 5 unobstructed sightlines), and `computeDebriefMetrics`.
- **Phase 6**: Unit-test `computeStrideVeerDeltaYaw` (`'right'` vs `'left'` opposite curvature signs, zero drift when stationary, road `0.02×` vs forest `1.0×` vs bog scaling, bounded per-step delta, and cumulative ~476 m circular path over long blind walks).
- Run `npm run lint`, `npm test`, and `npm run build` at the completion of each phase before committing.

## Implementation status

- Phase 6 implemented: persisted handedness setup, live F8 Right/Left/Off override, grounded distance-integrated terrain-scaled yaw, and orange stride-affected debrief segments with applied-angle feedback. Drift applies to realistic navigation only.
- Phase 6 verification: automated curvature/sign/terrain/frame-partition/circle tests; full checks recorded in the phase commit. Physical controller and live GPU/gameplay checks remain separate from these checks.

- Phase 4 implemented: grounded terrain-aware double-paces shared with discrete footstep audio, nine lower/four upper manual ranger beads, assisted count, N reset/V pull shortcuts, painted 0 m / 100 m stakes on a deterministic nearly level existing path, a printed calibration map marker and zoom-scaled rotating baseplate ruler. Calibration paths allow at most 3 m elevation variation over 100 m and 10% local grade; no world generation changes are made.
- Verification: `npm run test:navigation` exercises setup/localization, pace controls, baseplate canvas and WebGL stake rendering. Unit coverage includes real locomotion guards, step-pair counting, terrain/grade, partitioned travel, bead rollover, ruler scaling, deterministic multi-seed calibration and shared audio footfalls. Human listening and physical-controller checks are not automated by this fixture.

Validation completed for these implementations:

- Phase 6: 500/500 Node tests, TypeScript checking and production build passed before its commit.
- Phase 4: 508/508 Node tests, TypeScript checking, production build, navigation browser fixture, shelter/terrain rendering, audio waveform, all water GPU fixtures and Firefox keyboard checks passed. Firefox used geckodriver from `/tmp` without a system installation.
- A running-game Chrome smoke check passed: Learn Navigation launch, assisted pace increments while walking, counter pause with the full map open, N reset, V manual bead advancement and bead placement beside the compass. Physical-controller handling and human listening were not checked.

Drift tuning: baseline forest veering is half the initial phase 6 implementation. Swamp footing is 15% stronger at the same grade; road/track/boardwalk veering is 2% of the new forest baseline. Slope amplification is capped at 10 percentage points.
