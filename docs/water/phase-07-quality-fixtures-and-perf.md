# Phase 07 — Adaptive Quality Integration, Unified Rendering Suite & Performance Verification

> **Depends on:** Phases 01–06 complete
> **Requirements addressed:** Non-Functional (adaptive quality tiers via `qualityGovernor.ts`, `perfLogger.ts` / `F8` visibility, consolidated rendering checks, `docs/perf-ledger.md` tracking)

---

## 1. Objective

Harden the complete water system for production across all hardware tiers (`minimal` → `ultra`) and lock in automated regressions & performance telemetry:

1. **Unified `QualityProfile` water knobs (`src/game/qualityGovernor.ts`):**
   - Add explicit water budget fields to `QualityProfile` (`waterSimResolution`, `waterSimSpan`, `waterSplashScale`, `waterReflectionScale`) so every tier (`0..4`) scales GPU simulation, planar reflections, and `three.quarks` splash counts cohesively with adaptive hysteresis—zero ad-hoc scattered tier checks.
2. **Consolidated GPU verification script (`package.json`):**
   - Wire `check-water-sim-core.mjs`, `check-water-stream-rendering.mjs`, `check-water-standing-rendering.mjs`, and `check-water-splashes-rendering.mjs` into an ergonomic `npm run test:water` command (while keeping `npm run test:rendering` fast and green).
3. **Runtime perf visibility (`perfLogger.ts` / `MetsavaikusWorld.tsx` / `DebugConsoleOverlay.tsx`):**
   - Record water simulation + splash VFX CPU timing inside `propsMs` / `waterSimMs` diagnostics so `F8` Perf clearly surfaces water overhead and allows instant A/B toggle comparison (`waterSimEnabled` + `perfReflectionsEnabled`).
4. **Documentation & clean handoff:**
   - Finalize `src/world/AGENTS.md`, `src/game/AGENTS.md`, `src/components/AGENTS.md`, and `docs/water/README.md` status table so established architecture matches implementation 100%.

---

## 2. Verification & Acceptance Criteria
- [ ] `qualityGovernor.test.ts` verifies monotonic water quality scaling across `QualityTier 0..4`.
- [ ] `npm run lint`, `npm test`, `npm run test:rendering`, `npm run test:water`, and `npm run build` all pass 100%.
- [ ] Clean git history with every phase verified and committed.
