# Metsavaikus

Browser-based Estonian wilderness exploration and survival game. React owns menus and overlays; an imperative Three.js runtime owns the world, input, physics, simulation, and rendering. Vite bundles the application; `src/main.tsx` mounts `src/App.tsx`.

## Working principles

- Prefer clean code principles: cohesive modules, explicit dependencies, small interfaces, and one authoritative implementation of shared rules. Separate rendering, domain rules, and orchestration where their responsibilities differ. No GOD files - any file longer than about 500 lines requires a very good justification.
- No comments - code (and naming) needs to be self documenting
- Keep this file and the relevant child `AGENTS.md` files up to date whenever their respective area is touched. Describe the current implementation and its invariants; keep proposals separate from established architecture.
- Preserve deterministic world generation and shared geometry across rendering, collisions, weather cover, vegetation, and audio. The playable area spans 4.8 km per axis and terrain streams through a bounded local window.
- Verify behavior with the relevant checks before committing. Report runtime checks that were not performed; a type check does not validate GPU rendering or audible output.
- Commit small and often in meaningful batches
- No feature is complete before its tested, WHOLE test suite is green and code is committed.

## Read only the relevant subsystem guides

- **UI, title preloading, game phases, world lifecycle, keyboard and gamepad input, HUD, or React/runtime communication:** [src/components/AGENTS.md](src/components/AGENTS.md), also covering `src/App.tsx`.
- **Objects, houses, tents, campfires, terrain and grass streaming, vegetation, water, weather, maps, or spatial physics:** [src/world/AGENTS.md](src/world/AGENTS.md).
- **Inventory, survival, sleep, locomotion rules, quality adaptation, or performance logging:** [src/game/AGENTS.md](src/game/AGENTS.md).
- **Audio scheduling, playback, acoustic processing, events, or persistence:** [src/soundscape/AGENTS.md](src/soundscape/AGENTS.md).
- **Sound definitions, audio assets, biome layers, material sounds, or music content:** [src/config/soundscape/AGENTS.md](src/config/soundscape/AGENTS.md).
- **Translations or language switching:** [src/i18n/AGENTS.md](src/i18n/AGENTS.md).

## Verification and tooling

Use `package.json` as the command reference. `npm test` runs colocated Node/tsx tests; `npm run lint` is TypeScript checking; `npm run build` builds production assets. `npm run test:rendering` and `npm run test:audio` run browser checks under `scripts/` against fixtures in `tests/` and require Chrome/Chromium (`CHROME_BIN` can override discovery). `npm run test:keyboard` checks Firefox browser find and native UI input in an isolated profile; it requires Firefox and geckodriver (`FIREFOX_BIN`/`GECKODRIVER_BIN` override discovery), and geckodriver needs `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` in the environment or Firefox refuses the marionette context switch that the browser-find check needs.

Keep the asset-copy behavior in `vite.config.ts`: root-relative source asset URLs depend on it in production. Existing soundscape design and extension references are indexed in [docs/soundscape/README.md](docs/soundscape/README.md); verify historical delivery statements against the current code.

Title preloading fetches encoded recordings. Audio unlock starts sequential background decoding. The soundscape backend handles immediate playback requests.

When replacing procedural sound assets with recordings, follow the asset ID and reference rules in [src/config/soundscape/AGENTS.md](src/config/soundscape/AGENTS.md).

Performance investigations and implementation measurements are tracked in [docs/perf_findings.md](docs/perf_findings.md) and [docs/perf-ledger.md](docs/perf-ledger.md).

Append `perfCapture=1` to a game URL for a 30-second F8 Perf capture from the first gameplay frame. The browser console prints `[METSAVAIKUS_PERF:CAPTURE]` at completion.

Run `npm run perf:run` for the [production walking replay](docs/perf-replay.md). The runner handles both entry screens with the default loadout. Leave Chrome in the foreground. To measure an optimization, use `npm run --silent perf:compare -- BASE_DIR CANDIDATE_DIR SECTION SCENE`. The command reads only the requested summaries under `perf-runs/`. For startup comparisons, use `titleReadyMs` in each run manifest. Record the run IDs and relevant deltas in the performance ledger.

Ground-cover draw culling preserves seeded selection and covers both the player and horizontal mirror cameras. Tree detail compaction preserves shadow casters across fade bands. See [world rendering invariants](src/world/AGENTS.md).

Terrain compute kernel changes use the [Rust build and benchmark guide](wasm/README.md).

Navigation training phase status and verification are tracked in `docs/navigation-training-spec.md`; realistic navigation owns stride veering while arcade movement retains its existing behavior. The gameplay guide documents the reduced forest/swamp curvature and near-zero road drift.

`npm run test:navigation` checks handedness persistence/localization, manual and assisted pace controls, map baseplate drawing and calibration stakes in Chrome/WebGL.
