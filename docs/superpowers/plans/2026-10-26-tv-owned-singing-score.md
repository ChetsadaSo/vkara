# TV-owned singing score Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move microphone capture and singing-score calculation to the TV client while keeping the mobile client as a queue/playback remote.

**Architecture:** Reuse the existing browser-local `useSingingScore` engine in a TV-only settings panel. Add a bounded, ephemeral WebSocket score event accepted only from a TV connection; no raw audio, pitch samples, or durable score state leave the TV. Remove the microphone score controls from remote device settings.

**Tech Stack:** Bun workspaces, TypeScript, Vitest, Next.js/React, Zustand, Web Audio API, existing Elysia WebSocket room service, spatial-navigation TV components.

**Spec:** `docs/superpowers/specs/2026-10-26-tv-owned-singing-score-design.md`

## Global Constraints

- TV is the only client allowed to request microphone permission or publish score events.
- Do not use `MediaRecorder`, upload audio, persist microphone audio, persist score events, or add AI/server-side audio processing.
- Score failure must not stop room playback, queue operations, WebSocket reconnect, QR, fullscreen, or auto-next.
- `videoId` in a score event must match the currently playing room video; stale events are ignored/rejected.
- Score values sent over WebSocket must be finite and bounded: percentages 0–100, durations within the song duration, note counts non-negative integers.
- Keep the score UI in the existing TV settings rail so it cannot collide with QR, playlist, or player controls.
- Keep the feature behind `NEXT_PUBLIC_VKARA_SINGING_SCORE`; no production deployment is part of this implementation pass.

## Review Focus

- A remote client attempts to publish a score event — the server rejects it without broadcasting; covered in the room score-event tests.
- A TV publishes a result for an old song after auto-next — the event is rejected/ignored and playback state is unchanged; covered in the room score-event tests.
- A malformed score contains `NaN`, `Infinity`, negative duration, or a percentage over 100 — schema/helper fails closed; covered in validator and normalization tests.
- TV microphone denial or unsupported Web Audio — TV shows an error and releases audio without changing room playback; covered in TV session helper/lifecycle tests and existing hook cleanup tests.
- A refresh/room leave clears the local result and never rehydrates a score from persisted Zustand state; covered by TV score state tests and persistence review.

## File map

- `packages/room/src/websocket.ts`: shared score summary and score server-event transport types.
- `packages/validators/src/ws/client-message.ts`: Zod schema for the TV score publish message.
- `apps/api/src/modules/room/singing-score-events.ts`: server-side bounded validation and current-video/source authorization helper.
- `apps/api/src/modules/room/room-service.ts`: route the validated TV event to the room broadcast without mutating room playback.
- `apps/web/src/lib/tv-singing-score.ts`: pure TV eligibility, result-to-DTO, and stale-event helpers.
- `apps/web/src/components/pages/tv/tv-singing-score-panel.tsx`: TV-only score UI and microphone lifecycle adapter.
- `apps/web/src/components/pages/tv/tv-settings-panel.tsx`: mount the score panel in the existing spatial settings rail.
- `apps/web/src/components/settings/device-settings-section.tsx`: remove remote microphone score controls.
- `apps/web/src/store/youtubeStore.ts`: keep ephemeral read-only score event state in memory and clear it on room/video changes.
- `apps/web/src/locales/th.ts`, `apps/web/src/locales/en.ts`: TV-specific score copy and remote informational copy.
- `apps/web/tests/lib/tv-singing-score.test.ts`: pure helper and stale-event tests.
- `packages/validators/tests/singing-score-message.test.ts`: transport schema tests.
- `apps/api/tests/modules/room/singing-score-events.test.ts`: authorization and bounded-event tests.
- `docs/deploy/thai-karaoke-party-phase6.md`: update ownership/QA and rollout notes.

### Task 1: Add and authorize the score-event transport

**Files:**
- Modify: `packages/room/src/websocket.ts`
- Modify: `packages/validators/src/ws/client-message.ts`
- Create: `apps/api/src/modules/room/singing-score-events.ts`
- Modify: `apps/api/src/modules/room/room-service.ts`
- Test: `packages/validators/tests/singing-score-message.test.ts`
- Test: `apps/api/tests/modules/room/singing-score-events.test.ts`

**Interfaces:**
- Produce `SingingScoreSummary`, `SingingScoreUpdateStatus`, and `SingingScoreUpdate` types from `@vkara/room`.
- Accept client payload `{ type: 'publishSingingScore', videoId, status, result?, error? }` through the existing `ClientMessage` union.
- Broadcast `{ type: 'singingScoreUpdated', videoId, status, result?, error? }` through the existing room pub/sub path.
- Implement `validateSingingScoreUpdate(message, context): boolean` in `apps/api/src/modules/room/singing-score-events.ts`, where context contains `isTvConnection` and `activeVideoId`.

- [ ] **Step 1: Write failing validator tests** for a valid completed performance result, rejection of raw-audio/unknown score fields, malformed numbers, invalid status/result combinations, and stale/remote context.
- [ ] **Step 2: Run the focused validator/API tests and verify they fail because the message/type/helper do not exist.**
- [ ] **Step 3: Add the shared types and strict Zod shape** with bounded strings, finite numeric fields, 0–100 percentages, non-negative durations/counts, and status-specific optional fields.
- [ ] **Step 4: Implement `validateSingingScoreUpdate`** so only a TV connection can publish, `videoId` matches the active song for non-idle updates, and invalid result/error combinations fail closed.
- [ ] **Step 5: Add `publishSingingScore(ws, message)` to `room-service.ts`**; call `validateClientInRoom`, inspect the socket’s bound `isTvConnection`, load the room, throw `INVALID_MESSAGE` on failure, and publish only the sanitized event. Do not call `mutateRoom` or change playback fields.
- [ ] **Step 6: Run the focused tests and the validators/API room test projects; verify all pass.**
- [ ] **Step 7: Commit `feat(score): authorize tv score events`.**

### Task 2: Build the TV score adapter with TDD

**Files:**
- Create: `apps/web/src/lib/tv-singing-score.ts`
- Create: `apps/web/src/components/pages/tv/tv-singing-score-panel.tsx`
- Test: `apps/web/tests/lib/tv-singing-score.test.ts`

**Interfaces:**
- Implement `canStartTvSingingScore(input): boolean` requiring `featureEnabled`, `isTvClient`, a current playing video, valid duration, and an idle/completed/error score status.
- Implement `toSingingScoreSummary(result: SingingScore): SingingScoreSummary` with bounded finite values.
- Implement `shouldAcceptSingingScoreUpdate(update, activeVideoId): boolean` for stale-event filtering.
- `TvSingingScorePanel` reuses `useSingingScore`, `fetchSingingReference`, existing score formatting helpers, and `ensureConnectedAndSend`; it renders focusable start/stop controls and a TV-readable result card.

- [ ] **Step 1: Write failing pure tests** for TV-only start eligibility, result normalization, completed/error payload construction assumptions, and stale-event filtering.
- [ ] **Step 2: Run `bunx vitest run --config vitest.config.mts --project @vkara/web apps/web/tests/lib/tv-singing-score.test.ts` and verify the expected missing-export failures.**
- [ ] **Step 3: Implement the pure helpers** with no browser dependencies and no unbounded transport values.
- [ ] **Step 4: Run the helper tests and verify they pass.**
- [ ] **Step 5: Implement `TvSingingScorePanel`** so it fetches a reference for the current `playingNow`, falls back to clearly labeled performance scoring when appropriate, requests the TV microphone only from the Start action, stops on pause/song change/unmount, publishes recording/completed/error events, and never sends audio or samples.
- [ ] **Step 6: Add focused lifecycle assertions using the existing score hook cleanup test patterns; run the web score tests and verify no remote component is imported.**
- [ ] **Step 7: Commit `feat(score): add tv-owned score panel`.**

### Task 3: Integrate TV UI and ephemeral client state

**Files:**
- Modify: `apps/web/src/components/pages/tv/tv-settings-panel.tsx`
- Modify: `apps/web/src/components/settings/device-settings-section.tsx`
- Modify: `apps/web/src/store/youtubeStore.ts`
- Modify: `apps/web/src/locales/th.ts`
- Modify: `apps/web/src/locales/en.ts`
- Test: `apps/web/tests/lib/tv-singing-score.test.ts` (extend only for store-facing stale/clear behavior if needed)

**Interfaces:**
- Mount `TvSingingScorePanel` inside the existing TV settings rail without changing player chrome layout or focus keys for queue/fullscreen/settings.
- Remove `SingingScorePanel` from `DeviceSettingsSection`; mobile remains a remote and cannot request a microphone for score.
- Add a non-persisted `singingScoreUpdate` field and `clearSingingScoreUpdate` action to the Zustand state; handle `singingScoreUpdated` and clear it when the room or active `videoId` changes.

- [ ] **Step 1: Write failing integration tests or store-level assertions** proving a score event is accepted only for the current video, old video results are cleared, and the persisted slice excludes score state.
- [ ] **Step 2: Run the focused web tests and verify the new assertions fail.**
- [ ] **Step 3: Implement the in-memory store handling and persistence exclusion; do not add a remote score control.**
- [ ] **Step 4: Mount the TV panel after the room/participant settings section with existing spatial navigation styles; verify the panel is absent from remote device settings.**
- [ ] **Step 5: Add Thai/English copy for TV microphone permission, recording, fallback score, reference score, denial, unsupported browser, and “คะแนนทำงานบน TV” informational text where rendered.**
- [ ] **Step 6: Run focused web tests, typecheck, and lint; fix any focus, hydration, or persisted-state regressions.**
- [ ] **Step 7: Commit `feat(score): move singing score ownership to tv`.**

### Task 4: Full verification and documentation handoff

**Files:**
- Modify: `docs/deploy/thai-karaoke-party-phase6.md`
- Modify: `docs/deploy/thai-karaoke-party-oracle.md` only if release notes need a new tested commit (do not claim deployment here)

- [ ] **Step 1: Run focused score/transport tests, then `bun run test`; record the exact test counts.**
- [ ] **Step 2: Run `bun run typecheck`, `bun run lint`, `bun run build`, and `git diff --check`.**
- [ ] **Step 3: Use the UI skills routing output already selected for this TV interaction surface and run the browser QA on local/available preview: TV settings score control, denied permission, remote queue control during scoring, next-song cleanup, refresh, and WebSocket reconnect.**
- [ ] **Step 4: Update Phase 6 documentation to state that scoring is TV-owned, that remote microphone controls were removed, and that external microphone/singing still requires physical QA if not available in automation.**
- [ ] **Step 5: Commit `docs(score): document tv-owned scoring rollout`.**

## Deferred work

- Automatic score start when a song begins.
- Live score graph/lyrics pitch lane on the TV video.
- Persistent score history, popularity aggregation, leaderboard, and recommendations.
- Remote/WebRTC singing audio and selecting a phone as the microphone source.
- AI vocal separation or server-side scoring.
- Production deploy of this change; deploy only after the verification gate and explicit release instruction.
