# Thai Karaoke Party — Phase 6 AI singing score Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an opt-in browser-local singing score that compares microphone pitch/timing with an operator-provided reference melody without uploading or storing microphone audio.

**Architecture:** A new dependency-free `@vkara/singing-score` package owns the bounded reference schema, pitch samples, latency compensation, and pure scoring algorithm. The API exposes exact reference lookups from a private JSON catalog only when `VKARA_SINGING_SCORE` is enabled. The web remote uses Web Audio and a small autocorrelation detector in memory, with a settings panel gated by `NEXT_PUBLIC_VKARA_SINGING_SCORE`.

**Tech Stack:** Bun workspaces, TypeScript, Vitest, Elysia, Zod, Next.js/React, Web Audio API, existing env and locale conventions.

**Spec:** `docs/superpowers/specs/2026-10-25-ai-singing-score-design.md`

## Global Constraints

- The feature is disabled by default on API and web.
- Do not download, proxy, extract, or transform YouTube/TikTok media.
- Do not upload or permanently store microphone audio.
- Only exact operator-provided reference melodies may be scored.
- Production Oracle remains unchanged until the full verification gate passes and a separate deployment decision is made.
- Keep the existing room, queue, WebSocket, and YouTube playback fallback working when the feature is unavailable.

## Review Focus

- Malformed or oversized melody catalog entries must fail closed without exposing a filesystem path — covered by catalog parser tests in Task 2.
- Latency and missing pitch samples must reduce only the affected score, not crash or produce NaN — covered by scoring tests in Task 1.
- Browser permission denial and missing Web Audio APIs must release resources and return a user-visible error — covered by detector helpers and hook state tests in Task 3.
- Track changes and paused rooms must stop local capture without mutating room playback — covered by panel/session tests in Task 4.
- Both feature flags must remain off by default and must not mount routes/UI — covered by env and route tests in Task 2 and panel tests in Task 4.

### Task 1: Shared reference and scoring engine

**Files:**
- Create: `packages/singing-score/package.json`
- Create: `packages/singing-score/tsconfig.json`
- Create: `packages/singing-score/src/index.ts`
- Create: `packages/singing-score/tests/index.test.ts`

**Interfaces:**
- Produces `ReferenceMelody`, `MelodyNote`, `PitchSample`, `SingingScore`, `parseReferenceMelody`, and `scoreSinging` for API and web consumers.
- `scoreSinging(reference, samples, { latencyMs? })` returns rounded `overall`, `pitchAccuracy`, `timingAccuracy`, `matchedNotes`, `totalNotes`, and `durationMs`.

- [x] **Step 1: Write failing tests** for valid reference parsing, invalid bounds, exact pitch scoring, timing error, latency compensation, missing samples, and finite rounded output.
- [x] **Step 2: Run `bunx vitest run packages/singing-score/tests/index.test.ts --config vitest.config.mts` and verify the new tests fail because the package/functions do not exist.
- [x] **Step 3: Implement the smallest dependency-free parser and scorer** with bounded notes, cents error, onset error, 70/30 pitch/timing weighting, and latency subtraction.
- [x] **Step 4: Run the focused tests and verify they pass.**
- [x] **Step 5: Run `git diff --check` and commit `feat(score): add reference melody scoring engine`.

### Task 2: Feature flags, catalog boundary, and API route

**Files:**
- Modify: `packages/env/src/flags.ts`, `packages/env/src/server.ts`, `packages/env/src/index.ts`, `packages/env/tests/*`
- Modify: `apps/api/src/env.ts`, `apps/api/src/server.ts`, `.env.example`, `apps/api/.env.example`, `apps/web/.env.example`, `containers/aio/.env.example`, and relevant Docker build env files
- Create: `packages/env/src/singing-score.ts`
- Create: `apps/api/src/modules/singing-score/reference-catalog.ts`
- Create: `apps/api/src/modules/singing-score/routes.ts`
- Create: `apps/api/tests/modules/singing-score/reference-catalog.test.ts`
- Create: `apps/api/tests/modules/singing-score/routes.test.ts`

**Interfaces:**
- `getSingingScoreConfig` returns `{ enabled, catalogPath, maxNotes, maxDurationMs }` with safe defaults.
- `createSingingScoreElysia({ config, catalog? })` mounts `GET /singing-score/reference/:videoId` only when enabled and returns `{ enabled: true, supported, reference? }`.

- [x] **Step 1: Write failing env/config and route tests** for disabled 404, supported exact lookup, missing reference as `supported:false`, invalid catalog, note/duration bounds, and no path leakage.
- [x] **Step 2: Run the focused tests and verify the expected failures.**
- [x] **Step 3: Implement config parsing and a private catalog loader** that validates JSON once per route instance, caps entries, and never returns path details.
- [x] **Step 4: Mount the feature route in `apps/api/src/server.ts` and add documented env/build inputs** without changing existing defaults.
- [x] **Step 5: Run focused env/API tests and verify they pass.**
- [x] **Step 6: Run `git diff --check` and commit `feat(score): add gated melody reference API`.

### Task 3: Browser pitch detector and capture lifecycle

**Files:**
- Modify: `apps/web/tsconfig.json` path map and `apps/web/src/env.ts` as needed
- Create: `apps/web/src/lib/pitch-detection.ts`
- Create: `apps/web/src/lib/pitch-detection.test.ts`
- Create: `apps/web/src/hooks/use-singing-score.ts`
- Create: `apps/web/src/services/singing-score-api.ts`
- Modify: `packages/singing-score/src/index.ts` exports if browser types need them

**Interfaces:**
- `estimatePitch(buffer, sampleRate)` returns `{ frequencyHz, confidence } | null` and never throws for silence/noise.
- `useSingingScore({ startTimeMs, latencyMs, enabled, onResult, onError })` returns `{ status, start, stop, result, error }` and owns all microphone/audio cleanup.
- `fetchSingingReference(videoId)` returns the gated API response.

- [x] **Step 1: Write failing pitch-detector tests** for a generated sine wave, silence, and a low-confidence/noisy buffer.
- [x] **Step 2: Run the focused test and verify it fails because the detector is absent.**
- [x] **Step 3: Implement bounded autocorrelation pitch estimation** with confidence thresholding and no recording path.
- [x] **Step 4: Run the detector tests and verify they pass.**
- [x] **Step 5: Implement the hook** using `getUserMedia` only from `start`, `AnalyserNode` + `requestAnimationFrame`, bounded sample collection, timeline offset, and cleanup on stop/unmount/error.
- [x] **Step 6: Run web typecheck plus focused tests and fix any lifecycle/type errors.**
- [x] **Step 7: Commit `feat(score): add browser pitch capture lifecycle`.

### Task 4: Opt-in remote UI and localized state flow

**Files:**
- Create: `apps/web/src/components/settings/singing-score-panel.tsx`
- Modify: `apps/web/src/components/settings/device-settings-section.tsx`
- Modify: `apps/web/src/locales/en.ts`, `apps/web/src/locales/th.ts`
- Create: `apps/web/tests/lib/singing-score-panel.test.ts` for pure display/state helpers if needed

**Interfaces:**
- The panel reads `room.playingNow`, `room.currentTime`, and `room.isPlaying` from `useYouTubeStore`; it never sends a room command.
- It shows `Unsupported` for missing references, starts only for a supported currently playing video, stops/finalizes on explicit Stop or track change, and displays overall/pitch/timing percentages.

- [x] **Step 1: Write failing tests for unsupported state, start guard, latency bounds, and score label formatting.**
- [x] **Step 2: Run the focused tests and verify they fail.**
- [x] **Step 3: Implement the feature-flagged panel** with clear microphone permission copy, local latency calibration, loading/error/result states, and resource-safe track-change cleanup.
- [x] **Step 4: Add matching English and Thai locale keys and keep the panel absent when the flag is off.**
- [x] **Step 5: Run focused tests and web typecheck/build checks.**
- [x] **Step 6: Commit `feat(score): add opt-in singing score panel`.

### Task 5: Documentation and release verification

**Files:**
- Modify: `docs/architecture/thai-karaoke-party.md`
- Create: `docs/deploy/thai-karaoke-party-phase6.md`
- Modify: `README.md`, `containers/README.md`, and env examples as required by verification

- [x] **Step 1: Document the catalog JSON shape, private mount example, feature flags, calibration limits, cleanup/privacy behavior, and rollback (disable flags).**
- [x] **Step 2: Run `bun run test` and record the fresh result.
- [x] **Step 3: Run `bun run typecheck` and record the fresh result.
- [x] **Step 4: Run `bun run lint` and record the fresh result.
- [x] **Step 5: Run `bunx turbo run build --force` and record the fresh result.
- [x] **Step 6: Run Compose/config checks and `git diff --check`; inspect the complete diff against the design and mark any deferred limitations.
- [ ] **Step 7: Commit `docs(score): document Phase 6 operations and limits`.
