# Declarative soundscape runtime

Read [../../docs/soundscape/README.md](../../docs/soundscape/README.md) for the phase/spec index, and [../config/soundscape/AGENTS.md](../config/soundscape/AGENTS.md) for sound content. Match historical design statements to current implementation before relying on them.

## Runtime flow

`world/soundscapeAdapter.ts` creates the engine/backend/spatial provider, builds `WorldContext` from simulator state through a per-world geography cache (dynamic weather, structure, and motion remain fresh), and saves/restores snapshots. `world/soundEngine.ts` attaches the backend to its AudioContext and retains synth/fallback effects. `components/MetsavaikusWorld.tsx` supplies context, steps the engine, and emits physical interaction events.

- `types.ts`: single barrel of `export type` re-exports for the canonical contracts, so every consumer keeps importing from `./types`. The declarations live in type-only, erasable leaf modules under `types/`: `primitives.ts` (vector, clock domain, duration/distance/range inputs, time windows, bus IDs), `domain.ts` (biome, weather, player activity, gait, surface material, structural condition and feature unions), `conditions.ts` (declarative predicate objects), `triggers.ts` (trigger kinds, quota scope/period, schedule and limit definitions), `authoredDefinitions.ts` (config contracts for buses, assets, playback, spatial, sounds, materials, acoustics, biomes, reactions, disturbances, music, engine budgets and `SoundscapeConfig`), `worldContext.ts` (simulation events plus world/listener/player/structure context and the spatial query provider) and `runtimeState.ts` (lifecycle states, voice/disturbance diagnostics snapshots, validation issues and persisted state).
- `configSchema.ts`: validation, normalization, references, inheritance, and override merging. Invalid reloads preserve the previous valid configuration.
- `soundscapeEngine.ts`: coordination of event reactions/material sounds, continuous biome/weather layers, gait/physiology, music, reload, diagnostics, and snapshots.
- `eventBus.ts` and `conditionEvaluator.ts`: dispatch/deduplication/chain bounds and declarative predicates.
- `scheduler.ts` and `clocks.ts`: scheduling, quotas/cooldowns, real/simulation clocks, and seeded randomness.
- `instanceManager.ts`: active/virtual voice lifecycle, limits, and acoustic updates.
- `mixer.ts`, `acoustics.ts`, and `disturbanceManager.ts`: buses, enclosure/transmission processing, and spatial disturbance/recovery.
- `audioBackend.ts`: mock backend plus browser Web Audio loading, decoding/caching, MP3/synth voices, and spatial processing (`WebAudioHybridBackend` accepts an optional `resolveAssetUrl` override and `clearFailedAssets()` for dev tooling).

## Standalone Soundscape Designer

Run `npm run soundscape:designer` to launch the separate web-based editor and live simulator (`soundscape-designer.html`, `vite.soundscape-designer.config.ts`, `src/soundscapeDesigner/`, and `scripts/soundscape-designer-api.mjs`). It stays excluded from the main game production build (`npm run build`), runs `SoundscapeEngine` + `WebAudioHybridBackend` live against simulated biome/time/weather/shelter/player/feature contexts, hot-reloads edits in place, probes audio durations via `ffprobe`, reloads current config from disk (`GET /api/soundscape/config`), and writes changed TypeScript modules atomically back to `src/config/soundscape/` (`POST /api/soundscape/save`, with Vite HMR watching ignored for `src/config/soundscape/**` so saving does not interrupt live audio).

## Invariants

Keep real and simulation time explicit, especially across pause, fast-forward sleep, day rollover, and persistence. Keep content decisions in config and simulator-specific geometry queries in the adapter.

Route physical sounds from outcomes and preserve material, position, source IDs, correlation, and deduplication metadata. Check the legacy facade before adding playback to avoid playing an effect through both systems.

Use the shared `usesContinuousPlayback` policy for initial sources and recreated sources: gapless repeats (finite or infinite, including explicit zero pauses) use native looping; positive pauses use one-shot sources restarted by the instance timer. Keep finite completion governed by the target count.

Keep `src/soundscape/types/**` type-only: no values, no `as const`, and only `import type` between the leaf modules, so the contracts stay runtime-free and `types.ts` re-exports them without adding module requests. Import a leaf directly from inside `types/`; never import back through `types.ts`.

Respect voice/event/reaction limits and stable lifecycle ownership. Audio nodes and async loads must be cleaned up safely on stop, reload, and world disposal. Preserve backend interchangeability and deterministic mock tests.

## Verification

`instanceManager.test.ts` verifies repeat policy across source creation, condition/manual resume, gapless finite completion and positive-pause restart. `soundscapeEngine.test.ts` tests engine behavior with controllable clocks/backends. Run `npm test`, lint, and `npm run test:audio` as appropriate; audible mix, browser autoplay/resume, and spatial perception still require listening checks. F9 opens the UI diagnostics/audition/reload overlay.

Title preloading downloads the encoded files of registered, preload-enabled recordings. The Web Audio backend shares those downloads with playback and decodes on audio unlock; world disposal aborts pending fetches. Individual unavailable recordings follow the existing audio fallback.
