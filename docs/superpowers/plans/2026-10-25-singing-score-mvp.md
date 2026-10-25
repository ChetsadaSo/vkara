# Singing Score MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (recommended) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deploy a browser-local singing score that works immediately without AI or microphone upload, while retaining exact melody scoring for songs with approved references.

**Architecture:** Extend the existing dependency-free `@vkara/singing-score` package with a clearly labeled freeform performance scorer. The browser keeps microphone pitch samples in memory and chooses exact-reference scoring when the API returns a reference, otherwise it uses the fallback performance score. Production enables only the public web score flag; no catalog, audio worker, or server-side microphone processing is enabled.

**Tech Stack:** Bun workspaces, TypeScript, Vitest, Next.js/React, Web Audio API, existing feature flags and locale system.

**Spec:** `docs/superpowers/specs/2026-10-25-singing-score-mvp-design.md`

## Global Constraints

- Do not use AI, `MediaRecorder`, audio uploads, or persistent microphone audio.
- Keep scoring entirely in the singer's browser and stop all tracks/contexts on stop, pause, track change, unmount, and errors.
- Exact melody scores require an approved reference; never fabricate a melody from YouTube media.
- The fallback score must be labeled as a basic vocal-performance score, not melody accuracy.
- Keep room, queue, WebSocket, YouTube playback, and public API health working if scoring fails or is unsupported.
- Production must not enable vocal separation, singing-score API catalog routes, or any worker profile.

## Review Focus

- Silent/noisy microphone input must return finite low scores without NaN or runaway samples — covered by pure scorer tests in Task 1.
- A singer who stops early must not receive a perfect fallback score solely from a short sample — covered by coverage tests in Task 1.
- Missing reference API responses must start the fallback mode without requesting a second microphone stream — covered by panel/session tests in Task 2.
- Permission denial, pause, track change, and unmount must release the stream and `AudioContext` — covered by existing hook tests plus new lifecycle assertions in Task 2.
- The production build must expose the score panel while keeping the API catalog and AI/vocal worker off — covered by env/build/config checks in Task 3.

### Task 1: Add the no-reference performance scorer

**Files:**
- Modify: `packages/singing-score/src/index.ts`
- Modify: `packages/singing-score/tests/index.test.ts`

**Interfaces:**
- Add `SingingScoreMode = 'reference' | 'performance'`.
- Extend `SingingScore` with `mode` and a bounded `coveredDurationMs` field while preserving existing reference-score fields.
- Add `scoreVocalPerformance(samples: readonly PitchSample[], durationMs: number): SingingScore`.

- [ ] **Step 1: Write failing tests** for silent input, stable sung pitch, noisy/unstable pitch, and short coverage. Assert finite 0–100 values, `mode: 'performance'`, and that short coverage lowers `overall`.
- [ ] **Step 2: Run the focused package test and verify it fails because the new mode/scorer is absent.**
- [ ] **Step 3: Implement the smallest bounded scorer** using valid pitch samples, confidence filtering, nearest-semitone stability, voiced coverage, and a documented performance-only weighting. Do not change existing reference scoring behavior except to populate `mode: 'reference'` and `coveredDurationMs`.
- [ ] **Step 4: Run the focused tests and verify they pass.**
- [ ] **Step 5: Run package lint/typecheck and commit `feat(score): add browser performance scoring fallback`.**

### Task 2: Use fallback scoring in the existing mobile panel

**Files:**
- Modify: `apps/web/src/hooks/use-singing-score.ts`
- Modify: `apps/web/src/components/settings/singing-score-panel.tsx`
- Modify: `apps/web/src/lib/singing-score-panel.ts`
- Modify: `apps/web/src/locales/th.ts`
- Modify: `apps/web/src/locales/en.ts`
- Test: `apps/web/tests/lib/singing-score-panel.test.ts` and relevant hook/component tests

**Interfaces:**
- `useSingingScore` accepts a scoring mode or null reference and returns the same lifecycle states/result shape.
- `SingingScorePanel` uses exact reference scoring when `supported === true`; otherwise it offers the clearly labeled basic performance score while the room has a playing video and valid duration.

- [ ] **Step 1: Write failing tests** for fallback start eligibility, performance-mode label formatting, unsupported reference fallback, and duration/coverage display.
- [ ] **Step 2: Run focused web tests and verify the expected failures.**
- [ ] **Step 3: Update the hook/panel** so the microphone is requested only after Start, exact references remain preferred, fallback results show “คะแนนพื้นฐาน/Basic performance score”, and reference-only matched-note copy is not shown for fallback mode.
- [ ] **Step 4: Add Thai/English copy** explaining that the fallback measures vocal stability/coverage and is not melody accuracy.
- [ ] **Step 5: Run focused web tests and web typecheck; fix lifecycle or render errors.**
- [ ] **Step 6: Commit `feat(score): enable no-reference mobile score`.**

### Task 3: Release verification and Oracle deployment

**Files:**
- Modify: `containers/aio/.env.example` and deployment documentation as needed
- Modify: `docs/deploy/thai-karaoke-party-oracle.md`

**Interfaces:**
- Production web build receives `NEXT_PUBLIC_VKARA_SINGING_SCORE=true`.
- `VKARA_SINGING_SCORE` remains false/unset because no private reference catalog is mounted.
- `VKARA_VOCAL_SEPARATION` and its web flag remain false/unset; no worker is started.

- [ ] **Step 1: Run focused tests, full `bun run ci`, and `git diff --check`.**
- [ ] **Step 2: Build a new Linux ARM64 AIO image from the verified commit and validate Compose config without printing secrets.**
- [ ] **Step 3: Recreate only `vkara-aio`; leave PostgreSQL, Redis volume, Cloudflare Tunnel, and unrelated containers untouched.**
- [ ] **Step 4: Verify the AIO health check, public HTTPS, API health, and external WSS after the container is healthy.**
- [ ] **Step 5: Open the fresh HTTPS mobile/remote settings view and verify the basic score panel is visible without a reference catalog.**
- [ ] **Step 6: Update the production handoff with runtime tag, flags, tests, limitations, and rollback command; fast-forward `codex/release-oracle` only after all checks pass.**

## Deferred work

- Approved reference melody catalog for exact song-accuracy scoring.
- Global song popularity aggregation and recommendation UI.
- WebRTC remote singing audio with selectable remote/singer routing.
- DSP/AI vocal separation for local files.
