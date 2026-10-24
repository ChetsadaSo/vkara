# Thai Karaoke Queue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add singer-aware queue items, FIFO/Fair Queue scheduling, safe queue mutations, server permissions, and legacy/reconnect recovery while preserving vkara's existing media and room contracts.

**Architecture:** Keep queue entries flat and `YouTubeVideo`-compatible, adding runtime metadata for queue-item identity, singer identity/name, and priority. Normalize old rooms at the shared `@vkara/room` persistence boundary, schedule Fair Queue with a pure round-robin helper, and keep every mutation behind the existing Redis optimistic transaction. Extend WebSocket messages additively so old `videoId` clients continue to work while new clients target `queueItemId`.

**Tech Stack:** Bun, TypeScript, Elysia, Redis/ioredis, Zod, Zustand, React/Next.js, Vitest, existing vkara UI primitives.

**Spec:** `docs/superpowers/specs/2026-10-24-karaoke-queue-design.md`

## Global Constraints

- Preserve the existing YouTube iframe playback boundary; never download, proxy, extract, split, remix, or transform YouTube audio.
- Keep Redis as the live room store; do not add PostgreSQL, accounts, paid APIs, or new dependencies in this phase.
- Preserve room IDs, QR/remote/TV flows, TikTok support, and English/Vietnamese/Thai locales.
- Treat `video.id` as the media identity and `queueItemId` as the queue identity; never substitute one for the other in new queue commands.
- FIFO is the legacy/default mode; Fair Queue rotates singers without changing each singer's internal song order.
- Active duplicate checks cover only `playingNow` and `videoQueue`; history remains replayable.
- Client-supplied singer/host/device metadata is untrusted; the server derives actor identity and permissions from the room participant record.
- Every changed phase must pass `bun run test`, `bun run typecheck`, `bun run lint`, and `bunx turbo run build --force` before completion.
- Do not touch credentials, Oracle resources, billing, public ports, firewall rules, or production data.

## Review Focus

- Legacy room entries with missing metadata must normalize deterministically and remain playable; test legacy IDs, singer defaults, and idempotent reload in Task 1.
- Fair Queue must rotate `A1, B1, A2, B2` while preserving per-singer order and keeping priority items at the front; test scheduler edge cases in Task 1.
- Concurrent distinct adds must both survive, while an active duplicate must fail atomically and a history-only duplicate must succeed; test the Redis mutation boundary in Task 3.
- Queue mutations must address a queue item, reject incomplete/duplicate reorder sets, and enforce owner/host permissions server-side; test validator and permission paths in Tasks 2–3.
- Reconnect/TV restore and embed-skip must retain singer metadata and queue-item identity without allowing stale queue data to overwrite current additions; test restore/advance merge in Task 4.

## File Map

- Create `packages/room/src/karaoke-queue.ts`: queue item types, metadata factory, legacy normalization, queue references, FIFO/Fair ordering, and deterministic IDs.
- Modify `packages/room/src/websocket.ts`, `persisted-room.ts`, `test-fixtures.ts`, and `index.ts`: expose queue item types, queue mode, and normalized room defaults.
- Modify `packages/validators/src/ws/client-message.ts` and exports: validate singer metadata, queue mode, queue-item references, and reorder payloads.
- Create `apps/api/src/modules/room/queue-permissions.ts`: pure host/owner permission decisions for queue operations.
- Modify `apps/api/src/modules/room/room-commands.ts`, `room-service.ts`, `merge-queue-after-advance.ts`, `apply-tv-restore.ts`, `utils/room-store.ts`, and `utils/common.ts`: create/mutate/sanitize queue items, apply actor metadata, schedule fair advance, and persist migrations.
- Modify `apps/api/src/modules/url-commands/http-room-control.ts` and `http-snapshot.ts`: preserve agent singer metadata and queue fields for HTTP room control.
- Modify `apps/web/src/lib/room-queue.ts`, `hooks/use-player-action.ts`, `store/youtubeStore.ts`, queue/current/next components, and translations: send queue item references, expose queue mode, and show singers.
- Add focused tests in `packages/room/tests`, `packages/validators/tests`, `apps/api/tests/modules/room`, `apps/api/tests/utils`, and `apps/web/tests/lib`.
- Update `docs/architecture/thai-karaoke-party.md` with the shipped Phase 3 contract and limits.

### Task 1: Define queue items, normalization, and Fair Queue scheduling

**Files:**
- Create: `packages/room/src/karaoke-queue.ts`
- Modify: `packages/room/src/websocket.ts`
- Modify: `packages/room/src/persisted-room.ts`
- Modify: `packages/room/src/test-fixtures.ts`
- Modify: `packages/room/src/index.ts`
- Test: `packages/room/tests/karaoke-queue.test.ts`
- Test: `packages/room/tests/persisted-room.test.ts`
- Test: `packages/room/tests/persisted-room-invalid.test.ts`

**Interfaces:**
- Produces `QueueMode = 'fifo' | 'fair'` and `KaraokeQueueItem = YouTubeVideo & { queueItemId?: string; singerName?: string; singerDeviceId?: string; priority?: boolean }`.
- Produces `NormalizedKaraokeQueueItem` with required `queueItemId`, `singerName`, `singerDeviceId`, and `priority` runtime fields.
- Produces `createQueueItem(video, metadata): NormalizedKaraokeQueueItem`.
- Produces `normalizeQueueItem(raw, roomId, scope, index): NormalizedKaraokeQueueItem` and `normalizeQueueItems(raw, roomId, scope)`.
- Produces `orderQueueForPlayback(queue, mode): NormalizedKaraokeQueueItem[]` and `queueItemIdOf(item): string`.
- `Room.videoQueue`, `Room.historyQueue`, and `Room.playingNow` use the flat queue-item-compatible shape; `Room.queueMode` defaults to FIFO at runtime.

- [ ] **Step 1: Write failing queue item and scheduler tests**

  Add tests that a new item preserves the complete video and receives a queue ID plus bounded singer metadata; a legacy entry gets a deterministic ID and `Guest` defaults; repeated normalization does not change IDs; FIFO preserves input order; Fair Queue produces `A1, B1, A2, B2`, handles one singer with extra songs, and keeps priority items before ordinary rounds.

- [ ] **Step 2: Run the focused room tests to verify RED**

  Run `bunx vitest run --config vitest.config.mts --project @vkara/room packages/room/tests/karaoke-queue.test.ts packages/room/tests/persisted-room.test.ts packages/room/tests/persisted-room-invalid.test.ts`.
  Expected: import/function failures because the queue item module and metadata fields do not exist yet.

- [ ] **Step 3: Implement the shared queue model and normalizer**

  Add platform-crypto UUID generation with a safe fallback, deterministic `legacy:<room>:<scope>:<index>:<videoId>` IDs, trimmed singer defaults, and a `queueMode` fallback to FIFO. Keep raw metadata optional only for old payload compatibility; every normalizer/factory result must contain all runtime fields.

- [ ] **Step 4: Implement the pure Fair Queue ordering**

  Keep FIFO unchanged. For Fair Queue, emit priority items in their current order, group remaining items by first-seen singer device, and emit one item per group per round without reversing any singer's own sequence. Return new arrays without mutating the stored queue.

- [ ] **Step 5: Wire normalization into `Room` persistence and fixtures**

  Normalize `playingNow`, active queue, and history through the shared helper; default `queueMode` to `fifo`; retain all existing room defaults and hostile-input behavior. Update test fixtures only where required for the new optional contract.

- [ ] **Step 6: Run the focused room tests to verify GREEN**

  Re-run the Task 1 command. Expected: all queue and persistence tests pass with no warnings.

- [ ] **Step 7: Commit**

  ```bash
  git add packages/room/src packages/room/tests
  git commit -m "feat(room): add karaoke queue item model and fair scheduling"
  ```

### Task 2: Extend WebSocket validation and restore contracts

**Files:**
- Create: `packages/validators/src/youtube/queue-item.ts`
- Modify: `packages/validators/src/ws/client-message.ts`
- Modify: `packages/validators/src/index.ts`
- Test: `packages/validators/tests/client-message-queue.test.ts`
- Test: `apps/api/tests/schemas/client-message.test.ts`

**Interfaces:**
- Produces `queueItemInputSchema` for legacy/new restore entries with optional metadata fields bounded to the existing display/device limits.
- Extends `addVideo`/`playNow` with optional trimmed `singerName`.
- Extends `moveToTop` and `removeVideoFromQueue` with optional `queueItemId` plus legacy `videoId`, requiring at least one reference.
- Produces `moveQueueItem`, `reorderQueue`, and `setQueueMode` message variants; reorder IDs are non-empty, bounded, and unique.
- `TvRoomRestoreState` accepts queue-item metadata and optional `queueMode` without rejecting old raw video snapshots.

- [ ] **Step 1: Write failing validator tests**

  Assert new singer names and legacy add messages pass; invalid/overlong singer names fail; queue-item references pass; missing references and duplicate reorder IDs fail; valid FIFO/Fair mode and bounded restore metadata pass; unknown modes and oversized reorder lists fail.

- [ ] **Step 2: Run focused validator tests to verify RED**

  Run `bunx vitest run --config vitest.config.mts packages/validators/tests/client-message-queue.test.ts apps/api/tests/schemas/client-message.test.ts`.
  Expected: new payloads fail because the schemas do not define the added fields/messages.

- [ ] **Step 3: Implement queue-item and message schemas**

  Keep the existing discriminated-union base and message names. Add only additive optional fields for compatibility, use a shared reference refinement, cap queue operations at the existing restore maximum, and retain the current `videoId` meaning for playback/skip messages.

- [ ] **Step 4: Run focused validator tests to verify GREEN**

  Re-run the focused validator command. Expected: all new and existing schema cases pass.

- [ ] **Step 5: Commit**

  ```bash
  git add packages/validators/src packages/validators/tests apps/api/tests/schemas/client-message.test.ts
  git commit -m "feat(ws): validate singer and queue item commands"
  ```

### Task 3: Add server-owned singer metadata, queue mutations, permissions, and atomic adds

**Files:**
- Create: `apps/api/src/modules/room/queue-permissions.ts`
- Modify: `apps/api/src/modules/room/room-commands.ts`
- Modify: `apps/api/src/modules/room/room-service.ts`
- Modify: `apps/api/src/utils/room-store.ts`
- Modify: `apps/api/src/modules/url-commands/http-room-control.ts`
- Test: `apps/api/tests/modules/room/queue-permissions.test.ts`
- Test: `apps/api/tests/modules/room/queue-commands.test.ts`
- Test: `apps/api/tests/utils/room-store.test.ts`
- Test: extend `apps/api/tests/modules/room/room-commands.test.ts`

**Interfaces:**
- Produces `QueueActor = { deviceId: string; singerName: string }` and pure `canManageQueue(room, deviceId)` / `canRemoveQueueItem(item, deviceId, isHost)` decisions.
- `addVideoToRoom(roomId, video, actor?)` and `playVideoNowInRoom(roomId, video, actor?)` create or preserve queue-item metadata while keeping embeddability checks.
- Server resolves a queue reference by `queueItemId` first, then legacy `videoId`; new add/play commands derive `deviceId` and default singer name from `room.participants`.
- `moveToTop`, `moveQueueItem`, `reorderQueue`, `shuffleQueue`, `clearQueue`, `clearHistory`, and `setQueueMode` run in `mutateRoom`; hosts control global reorder/priority operations, while participants may remove only their own item.

- [ ] **Step 1: Write failing permission and queue mutation tests**

  Cover host/member decisions, owner-only removal, queue-item-first reference resolution, invalid reorder atomicity, metadata on first add and appended add, active duplicate rejection, history-only replay acceptance, and priority marking.

- [ ] **Step 2: Run focused API queue tests to verify RED**

  Run `bunx vitest run --config vitest.config.mts --project @vkara/api apps/api/tests/modules/room/queue-permissions.test.ts apps/api/tests/modules/room/queue-commands.test.ts apps/api/tests/modules/room/room-commands.test.ts apps/api/tests/utils/room-store.test.ts`.
  Expected: missing queue permission/helper behavior and metadata assertions fail against the current video-only commands.

- [ ] **Step 3: Implement server-owned actor resolution and queue creation**

  Pass a bounded singer name override only for the current actor, derive the device identity from the joined socket/session, use `createQueueItem` for normal/play-now/priority/imported entries, and preserve existing HTTP agent calls with their session display name.

- [ ] **Step 4: Implement queue-item reference mutations and host checks**

  Resolve IDs inside the same `mutateRoom` transaction, reject stale/missing items with the existing queue/video error code, require host for global reorder/priority/clear/shuffle/mode operations, and allow a participant to remove only an item whose `singerDeviceId` matches their actor identity.

- [ ] **Step 5: Add atomic concurrent-add coverage**

  Exercise two distinct `mutateRoom` calls against a WATCH/MULTI-capable fake Redis with an interleaved read/commit so both queue items survive after retry. Exercise two active copies of the same video and assert only one remains; assert a history-only copy is accepted.

- [ ] **Step 6: Run focused API queue tests to verify GREEN**

  Re-run the Task 3 command. Expected: permission, metadata, duplicate, mutation, and concurrent-add tests pass.

- [ ] **Step 7: Commit**

  ```bash
  git add apps/api/src/modules/room apps/api/src/utils/room-store.ts apps/api/src/modules/url-commands/http-room-control.ts apps/api/tests/modules/room apps/api/tests/utils/room-store.test.ts
  git commit -m "feat(room): add singer-aware queue mutations and permissions"
  ```

### Task 4: Integrate Fair Queue advance, restore, sanitization, and reconnect recovery

**Files:**
- Modify: `apps/api/src/modules/room/room-commands.ts`
- Modify: `apps/api/src/modules/room/merge-queue-after-advance.ts`
- Modify: `apps/api/src/modules/room/apply-tv-restore.ts`
- Modify: `apps/api/src/modules/room/room-service.ts`
- Modify: `apps/api/src/utils/common.ts`
- Modify: `apps/api/src/modules/url-commands/http-snapshot.ts`
- Test: `apps/api/tests/modules/room/advance-queue.test.ts`
- Test: `apps/api/tests/modules/room/apply-tv-restore.test.ts`
- Test: `apps/api/tests/modules/room/queue-recovery.test.ts`
- Test: `apps/api/tests/utils/common.test.ts`

**Interfaces:**
- `resolveNextEmbeddableFromQueue` and `mergeQueueAfterAdvance` preserve the full queue-item type and compare queue item identity, not only video IDs.
- `nextVideoInRoom` applies `orderQueueForPlayback(room.queueMode ?? 'fifo', queue)` before embed checks and preserves concurrent additions after the snapshot by queue item ID.
- `applyTvRestoreToRoom` normalizes legacy/new restore entries and preserves singer/priority/mode metadata while still clearing history as before.
- `cleanUpRoomField` returns sanitized queue items with metadata intact; HTTP snapshots expose the same queue fields.

- [ ] **Step 1: Write failing advance/restore/recovery tests**

  Assert Fair Queue advances A1→B1→A2, skipped unembeddable items retain the remaining singer order, concurrent queue additions are not dropped, legacy TV restore receives stable metadata, and cleaned/rejoined payloads preserve queue item IDs and singer names.

- [ ] **Step 2: Run focused advance/restore tests to verify RED**

  Run `bunx vitest run --config vitest.config.mts --project @vkara/api apps/api/tests/modules/room/advance-queue.test.ts apps/api/tests/modules/room/apply-tv-restore.test.ts apps/api/tests/modules/room/queue-recovery.test.ts apps/api/tests/utils/common.test.ts`.
  Expected: Fair Queue, queue identity, and metadata assertions fail against video-only advance/restore paths.

- [ ] **Step 3: Implement type-preserving advance and merge**

  Make the embeddability resolver generic over `YouTubeVideo` extensions, schedule Fair Queue before checking embeds, archive the complete current item, and merge concurrent additions by `queueItemId` with a legacy `video.id` fallback only for unnormalized test/old data.

- [ ] **Step 4: Implement restore and client sanitization**

  Normalize restored arrays with the room ID and scope, default queue mode, preserve item metadata through `sanitizeVideoForClient`, and keep password/client stripping unchanged.

- [ ] **Step 5: Run focused advance/restore tests to verify GREEN**

  Re-run the Task 4 command. Expected: all focused queue recovery and existing sanitization tests pass.

- [ ] **Step 6: Commit**

  ```bash
  git add apps/api/src/modules/room apps/api/src/utils/common.ts apps/api/src/modules/url-commands/http-snapshot.ts apps/api/tests/modules/room apps/api/tests/utils/common.test.ts
  git commit -m "feat(room): preserve singer queue state across advance and restore"
  ```

### Task 5: Use queue-item IDs in web actions and show singer/current/next metadata

**Files:**
- Modify: `apps/web/src/lib/room-queue.ts`
- Modify: `apps/web/src/hooks/use-player-action.ts`
- Modify: `apps/web/src/components/pages/youtube/VideoList.tsx`
- Modify: `apps/web/src/components/pages/youtube/VideoListItem.tsx`
- Modify: `apps/web/src/components/pages/youtube/VideoQueue.tsx`
- Modify: `apps/web/src/components/pages/youtube/NowPlayingBar.tsx`
- Modify: `apps/web/src/components/pages/youtube/PlayerColumn.tsx`
- Modify: `apps/web/src/components/pages/tv/tv-queue-panel.tsx`
- Modify: `apps/web/src/components/pages/tv/tv-queue-video-card.tsx`
- Modify: `apps/web/src/components/pages/tv/tv-player-top-bar.tsx`
- Modify: `apps/web/src/components/pages/tv/tv-next-up-gate.tsx` or `tv-next-up-overlay.tsx`
- Modify: `apps/web/src/locales/en.ts`
- Modify: `apps/web/src/locales/vi.ts`
- Modify: `apps/web/src/locales/th.ts`
- Test: `apps/web/tests/lib/room-queue.test.ts`
- Test: `apps/web/tests/lib/tv-room-recovery.test.ts`

**Interfaces:**
- `isVideoInRoom` keeps active duplicate guarding by `video.id`; `queueItemIdOf` is used for action references and list/focus keys.
- `usePlayerAction` sends `queueItemId` for remove/move when present and keeps the old video-ID fallback for legacy/local entries; it exposes a host-gated `setQueueMode` action.
- Remote queue rows, TV queue cards, current-playing bars, and next-up overlays show singer names when available and keep existing title/channel/media rendering.

- [ ] **Step 1: Write failing web tests**

  Assert active duplicate detection still uses video ID, queue references prefer `queueItemId` over video ID, and TV snapshots carry queue metadata through recovery. Add a translation-shape assertion for the three locales if the existing locale test harness supports it.

- [ ] **Step 2: Run focused web tests to verify RED**

  Run `bunx vitest run --config vitest.config.mts --project @vkara/web apps/web/tests/lib/room-queue.test.ts apps/web/tests/lib/tv-room-recovery.test.ts`.
  Expected: queue reference and metadata assertions fail before the client changes.

- [ ] **Step 3: Implement queue-item-aware actions and list keys**

  Keep search/playback inputs as `YouTubeVideo`, read optional queue metadata only when the item came from a room queue, and use `queueItemId` for virtualized row keys, TV focus keys, remove, and move messages.

- [ ] **Step 4: Implement host-gated mode selection and singer display**

  Use the existing device ID and participant role pattern to expose FIFO/Fair selection to hosts, send `setQueueMode`, and add concise localized singer labels to queue/current/next surfaces without changing the player embed.

- [ ] **Step 5: Run focused web tests to verify GREEN**

  Re-run the Task 5 command. Expected: focused web tests pass and all three locale files contain the new queue labels.

- [ ] **Step 6: Commit**

  ```bash
  git add apps/web/src apps/web/tests/lib/room-queue.test.ts apps/web/tests/lib/tv-room-recovery.test.ts
  git commit -m "feat(web): show singers and use queue item identity"
  ```

### Task 6: Documentation, full verification, and whole-branch self-review

**Files:**
- Modify: `docs/architecture/thai-karaoke-party.md`
- Test: full repository suite and production build

- [ ] **Step 1: Run the complete required checks**

  Run, in order:

  ```bash
  bun run test
  bun run typecheck
  bun run lint
  bunx turbo run build --force
  ```

  Expected: all commands exit 0; API, web, and TV verification remain green.

- [ ] **Step 2: Review the diff against the Phase 3 spec**

  Confirm queue item identity is separate from video identity, history replay remains possible, fair order is stable, server permissions are not client-only, old rooms and old WS payloads normalize, reconnect/TV restore retains metadata, and no YouTube media-processing or Oracle mutation path exists.

- [ ] **Step 3: Update architecture notes**

  Record the runtime queue-item fields, FIFO/Fair semantics, permission boundary, migration behavior, and known UI/legacy limits in `docs/architecture/thai-karaoke-party.md`.

- [ ] **Step 4: Commit documentation**

  ```bash
  git add docs/architecture/thai-karaoke-party.md
  git commit -m "docs(queue): record Thai karaoke queue architecture"
  ```

- [ ] **Step 5: Perform the final self-review**

  Read `superpowers:requesting-code-review`'s reviewer checklist and inspect the complete branch diff against the design, plan, test output, and ledger. Record `Final review: self-review (no subagent tool)` and any deferred minor findings in the SDD ledger before using the finishing-branch workflow.
