# Thai Karaoke Queue Design

**Date:** 2026-10-24  
**Scope:** Phase 3 — queue items, singers, fair scheduling, permissions, and recovery

## Intent

Turn vkara's existing video queue into a karaoke party queue without breaking the
YouTube iframe player, room IDs, QR remote flow, WebSocket session, TikTok support,
or existing English/Vietnamese clients. Each queued song needs an identity that is
different from its YouTube video ID, a singer, and enough server-owned metadata to
apply fair scheduling and permissions safely.

## Current state

- `Room` persists `playingNow`, `videoQueue`, and `historyQueue` in Redis. The API
  mutates a room with Redis `WATCH`/`MULTI` retries, so concurrent room commands have
  an optimistic atomic boundary already.
- Queue arrays currently contain plain `YouTubeVideo` values. Duplicate checks use
  the video ID in the current song and active queue, while history is intentionally
  excluded; this already permits replaying a song after it has finished.
- WebSocket messages validate video payloads but queue removal/reordering currently
  addresses items by video ID. Existing clients do not send singer metadata.
- Both the remote and TV UI read queue entries as `YouTubeVideo`, so a nested queue
  item wrapper would require broad player and component changes.
- Room persistence normalization already backfills missing arrays and flags, which is
  the migration boundary for rooms created before this phase.

## Goals

- Add a runtime queue-item identity (`queueItemId`) separate from `video.id`.
- Store singer name and singer device identity with each current/queued/history item.
- Allow one participant to add multiple different songs; reject duplicate active video
  IDs atomically while allowing the same video after it leaves active playback.
- Support FIFO and Fair Queue modes. Fair Queue rotates singers round-robin and keeps
  each singer's own insertion order.
- Preserve priority insertion, queue remove/move/reorder/clear/shuffle operations,
  and make host-only operations enforceable by the server.
- Keep old queue payloads readable and give old WebSocket clients a `videoId`
  compatibility path while new clients use `queueItemId`.
- Show singer metadata for current/next/queue entries in the remote and TV surfaces,
  with the participant display name as the default singer.
- Recover queue metadata on reconnect and migrate old rooms deterministically without
  losing existing videos.
- Prove concurrent adds, queue mutations, skip/advance, restore, and validation with
  automated tests.

## Non-goals

- No PostgreSQL, account system, billing, Oracle changes, or public network changes.
- No audio download, extraction, splitting, remixing, proxying, or replacement of the
  YouTube iframe playback boundary.
- No drag-and-drop UI, per-song voting, song limits, or automatic singer accounts in
  this phase; the server contracts support explicit index reordering and the UI keeps
  the existing compact controls.
- No change to the existing YouTube/TikTok media schemas beyond queue metadata carried
  alongside a video.

## Anti-goals

- Do not use the YouTube video ID as the queue item's identity.
- Do not check history when enforcing active duplicate rules.
- Do not trust a client-supplied singer device ID or host flag for authorization.
- Do not let fair scheduling reorder songs within one singer's sequence.
- Do not silently discard queue entries during TV recovery or legacy normalization.

## Approaches considered

### A. Flat `KaraokeQueueItem` metadata — chosen

Keep all existing video fields at the same object level and add `queueItemId`,
`singerName`, `singerDeviceId`, and `priority`. This is the smallest compatible
shape: existing thumbnails, player, search history, and TV cards can still consume
the object as a `YouTubeVideo`, while queue commands can target the separate item ID.
The TypeScript metadata fields remain optional at the raw input boundary only so old
clients and persisted rooms can be normalized safely; server-created and normalized
runtime entries always receive them.

### B. Nested `{ video, item }` values

This is the cleanest conceptual model, but it would require changing nearly every
player, queue, history, TV, recovery, and personalization call site in one phase.
It increases migration and compatibility risk without improving the party behavior.

### C. Parallel metadata map

Keep video arrays unchanged and store queue metadata in a second map keyed by video ID.
This cannot represent repeated queue entries safely, makes reorder/restore races easy
to get wrong, and conflicts directly with the requirement for a queue-item ID.

## Chosen design

### Shared queue item and migration boundary

`packages/room/src/karaoke-queue.ts` defines the queue mode, queue item metadata,
runtime item factory, legacy normalization, fair ordering, and item lookup helpers.
The `Room` contract changes queue arrays to `KaraokeQueueItem[]` and adds an optional
`queueMode` field defaulting to `fifo` for legacy type compatibility.

`normalizePersistedRoom` maps every array entry through the same normalizer. New IDs
are generated with the platform crypto UUID when available. Legacy entries receive a
deterministic ID containing the room, collection, index, and video ID, so loading the
same old room does not churn IDs. Legacy singer metadata uses `Guest` and a stable
room-scoped singer key; a later room mutation persists the normalized form.

### Queue semantics

- FIFO uses the active array order.
- Fair Queue keeps priority entries first, then groups ordinary entries by
  `singerDeviceId` in first-appearance order and emits one entry per singer per round.
  The next round starts with the first remaining singer. Each singer's group is never
  internally reversed or sorted.
- Priority insertion (`addVideoAndMoveToTop` and `moveToTop`) marks an item as
  priority and places it at the front. It is still a normal queue item with its own
  ID and singer metadata.
- Queue advance schedules the selected order before checking embeddability, then
  preserves the untouched item objects and any concurrent additions using item IDs.
- `isVideoAlreadyInRoom` checks only `playingNow` and `videoQueue`; history remains
  replayable.

### WebSocket and authorization

Add optional `singerName` to add/play messages and `queueMode`, `queueItemId`, and
explicit reorder messages to the validator contract. Removal and move commands accept
`queueItemId` and legacy `videoId`; the server resolves the item ID first and uses the
video ID only for old clients. The server ignores a client actor identity and derives
the singer device/name from the joined participant, allowing only a bounded display-name
override for the current actor.

Any participant may add songs and may remove their own active queue item. Hosts may
remove any item and may priority-insert, move/reorder, shuffle, clear the queue/history,
and change FIFO/Fair mode. Existing play/next behavior remains available to preserve
the current remote contract; the server continues to validate room membership and
embeddability before mutating playback.

All changes run through `mutateRoom`, so concurrent additions either both commit with
distinct queue item IDs or one receives the existing active-duplicate error. Room
updates broadcast the normalized queue state, which also makes reconnect recovery
include singer metadata automatically.

### UI

The remote queue displays singer name beside each item and uses `queueItemId` for
virtual/list keys and queue commands. The current/next metadata surfaces display the
singer when present and retain the existing title/channel layout otherwise. The TV
queue cards show the singer line and use queue-item IDs for focus keys; legacy payloads
are normalized before render. The existing participant display-name flow is the
per-device default singer input, so old search actions remain one-click compatible.

### Failure and recovery behavior

Malformed metadata is trimmed/clamped at validation and normalization boundaries.
Unknown queue modes fall back to FIFO. Invalid reorder sets fail atomically without
changing the queue. A queue item missing an old ID is normalized before command
processing. Embeddability failures still skip safely; a skipped item is archived or
discarded according to the existing advance path without affecting other singer order.

## Constraints

- Use the existing Bun, TypeScript, Turborepo, Vitest, Elysia, Redis, and Zod stack.
- Add no dependency for UUIDs or drag/drop; use platform crypto and existing UI code.
- Preserve MIT attribution and the existing YouTube terms/legal boundary.
- Do not touch credentials, Oracle resources, billing, firewall rules, or production
  data during local development.
- Run repository tests, typecheck, lint, and production build before completion.

## Acceptance checks

- A legacy room normalizes deterministically with queue IDs, default singer metadata,
  and `fifo` mode; existing video fields remain intact.
- Two concurrent distinct additions both survive with different queue item IDs; an
  active duplicate is rejected while a history-only duplicate is accepted.
- Fair Queue yields `A1, B1, A2, B2` for two singers while preserving each singer's
  insertion order and keeping priority items first.
- Queue removal/move/reorder validates queue item IDs, permits owner/host behavior,
  and leaves the room unchanged on invalid reorder requests.
- Non-host priority/clear/shuffle/mode changes fail server-side.
- TV restore and WebSocket schema tests accept legacy videos and new queue metadata;
  reconnect receives the same queue item IDs and singer names.
- Remote and TV builds keep the existing player, QR, room, and media behavior.
