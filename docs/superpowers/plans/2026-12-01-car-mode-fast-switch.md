# Car Mode Fast Switch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make car mode prepare the current/next song early and fast-switch the single shared SureRod Music stream for the room host.

**Architecture:** Keep the existing `CarModeAudioPlayer` and same-origin music proxy. Add a small pure decision/request layer in `car-mode-music.ts`; the component queues the current track plus the first room-queue item and requests one skip vote when the shared stream is on another track. A public flag disables fast-switch later.

**Tech Stack:** Next.js/React, TypeScript, Vitest, Elysia proxy route, Docker Compose AIO.

**Spec:** `docs/superpowers/specs/2026-12-01-car-mode-fast-switch-design.md`

## Global Constraints

- Do not change TV rendering or room queue permissions.
- Do not expose SureRod Music admin endpoints directly to the browser.
- Keep fast-switch disabled by setting `NEXT_PUBLIC_VKARA_CAR_MODE_FAST_SWITCH=false`.
- Do not claim deployment success without fresh tests, build, health, and physical metadata checks.

## Review Focus

- A non-host must not send queue or skip requests; cover with component/data-flow review and existing host-only path.
- A matching remote track must not trigger skip; cover `shouldFastSwitchCarMusic`.
- A paused or missing remote track must not trigger skip; cover the same helper.
- A failed heartbeat/vote must leave playback recoverable; cover `requestCarMusicSkip` returning false.
- Disabling the flag must preserve the existing waiting behavior; cover `isCarModeFastSwitchEnabled`.

### Task 1: Pure car-music fast-switch helpers

**Files:**
- Modify: `apps/web/src/lib/car-mode-music.ts`
- Test: `apps/web/tests/car-mode-music.test.ts`

**Interfaces:**
- Produce `isCarModeFastSwitchEnabled(configured?: string): boolean`.
- Produce `shouldFastSwitchCarMusic(input: { currentVideoId: string | null; roomVideoId: string | null; paused: boolean }): boolean`.
- Produce `requestCarMusicSkip(browserApiUrl: string, listenerId: string, fetcher?: typeof fetch): Promise<boolean>`.

- [ ] Write failing tests for flag parsing, skip eligibility, heartbeat/vote request order, and failed requests.
- [ ] Run `bun test apps/web/tests/car-mode-music.test.ts` and verify the new assertions fail for missing helpers.
- [ ] Implement the three helpers with same-origin URLs and `{ listenerId, action: 'skip' }`.
- [ ] Run the focused test and verify it passes.

### Task 2: Same-origin music action proxy and public flag

**Files:**
- Modify: `apps/web/src/app/api/music-bridge/[...path]/route.ts`
- Modify: `packages/env/src/web-public.ts`
- Modify: `apps/web/src/env.ts`
- Modify: `docker-compose.yml`
- Test: `apps/web/tests/car-mode-music.test.ts`

**Interfaces:**
- Proxy allows `listeners/heartbeat` and `votes` using the existing upstream `/api/music/*` mapping.
- Browser env exposes `NEXT_PUBLIC_VKARA_CAR_MODE_FAST_SWITCH`.

- [ ] Add the two allowlisted paths and public build argument.
- [ ] Add the env runtime mapping and test default/false flag behavior.
- [ ] Run focused tests, typecheck, and lint.

### Task 3: Pre-warm and host fast-switch in the player

**Files:**
- Modify: `apps/web/src/components/pages/youtube/CarModeAudioPlayer.tsx`

**Interfaces:**
- Keep `CarModeAudioPlayer({ enabled }: { enabled: boolean })` unchanged.
- Queue the first `room.videoQueue` item when the host syncs car-mode status.
- Call `requestCarMusicSkip` only when the feature flag is enabled, the client is host, the bridge has a different active track, and cooldown permits.

- [ ] Extend the room ref with `videoQueue` and a skip cooldown/in-flight guard.
- [ ] Trigger sync when the first room-queue item changes, not only when `playingNow` changes.
- [ ] Fetch bridge queue before the ready return so the next item can be pre-warmed while the current item is playing.
- [ ] Queue current/next as needed, then request one skip vote for an active mismatched track.
- [ ] Reset refs when car mode is disabled and preserve the existing playback fallback.
- [ ] Run focused tests, full test suite, typecheck, lint, and production build.

### Task 4: Commit, deploy, and verify

**Files:**
- Modify: no additional production files.

- [ ] Commit the tested change with a focused commit message.
- [ ] Build an ARM64 AIO image tagged with the commit and `NEXT_PUBLIC_VKARA_CAR_MODE_FAST_SWITCH=true`.
- [ ] Replace only `vkara-aio`; leave Cloudflare Tunnel and PostgreSQL untouched.
- [ ] Verify public HTTP endpoints, WSS handshake, container health, and recent logs.
- [ ] Reload the connected Galaxy target and verify Media Session artwork remains a QR data URL.
- [ ] Report the exact tag, tests, health, and any remaining shared-stream limitation.
