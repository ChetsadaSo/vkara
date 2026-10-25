# Thai Karaoke Party Architecture

## Baseline architecture

```text
Browser / TV
  ├─ Next.js app (`apps/web`)
  │   ├─ locale route: `apps/web/src/app/[locale]`
  │   ├─ i18n: `apps/web/src/locales` + `next-international`
  │   ├─ phone remote / TV player / QR / queue UI
  │   └─ WebSocket client store
  └─ HTTP + WebSocket
      └─ Bun + Elysia API (`apps/api`)
          ├─ room service and commands
          ├─ YouTube search / embed checks
          └─ Redis room state and cache

Shared contracts
  ├─ `packages/validators`: Zod HTTP and WebSocket schemas
  ├─ `packages/room`: room state, playback, persistence normalization
  ├─ `packages/youtube`: video and YouTube helpers
  └─ `packages/env`: server/client environment and feature flags
```

## Existing behavior verified in Phase 0

- Room state is persisted in Redis and mutated with optimistic `WATCH`/`MULTI` retries.
- The room model already supports a current video, queue, history, participants, host migration, room lock, reconnect secrets, and playback synchronization.
- WebSocket messages are validated before dispatch; server-side role checks and room commands are already present.
- YouTube search uses an existing provider pipeline with metadata mapping, channel/live metadata caching, in-flight deduplication, and optional embed-playability filtering.
- The web app has normal, remote, and TV layouts; QR invite and room query handling are already locale-aware.
- Docker has `aio`, split API/web, Redis bundle, and optional Whisper profiles. The AIO image is based on `oven/bun:1.3.13-alpine` and embeds Caddy plus Redis.

## Phase 0 verification

Environment: Apple Silicon macOS, `arm64`, Bun `1.4.4`, Node `24.14.0`. Docker CLI is installed but the configured Colima daemon was not running, so container execution was not attempted.

| Check | Result |
| --- | --- |
| `bun install --frozen-lockfile` | Pass; 1087 packages installed |
| `bun run test` | Pass; 125 files / 709 tests |
| `bun run typecheck` | Pass |
| `bun run lint` | Pass; 13 tasks |
| `bun run build` | Pass; API + web build, 14 static pages, TV verification OK |

## Target architecture by phase

1. **Thai localization:** extend the existing locale boundary only; no API or room contract changes.
2. **Smart search:** introduce a provider interface and pure rule-based scorer in the API; cache and deduplicate requests without bypassing YouTube limits.
3. **Karaoke queue:** add queue-item identity and singer metadata at shared validator/room boundaries, then update server commands and both UI surfaces with concurrency tests.
4. **Persistent user data:** add PostgreSQL as a separate data boundary for favorites/history/playlists; Redis remains the live room store.
5. **Rights-confirmed AI:** isolate upload validation, job state, worker processing, and local audio playback; YouTube playback remains iframe-only.
6. **AI singing score:** keep the microphone path in the browser, score only against an operator-provided rights-confirmed melody catalog, and leave the feature disabled until the catalog and consent workflow are ready.
7. **Oracle deployment:** keep PostgreSQL/Redis private, expose only the web edge through Cloudflare Tunnel, and separate any CPU-heavy worker.

## Phase 2 implementation — Smart Karaoke Search

The YouTube search path now keeps the original query and an explicit `general`/`karaoke` mode at the web/API boundary. The initial Karaoke request is expanded once with `karaoke` and `คาราโอเกะ`; pagination continues with YouTube's opaque continuation token and does not issue additional query variants.

```text
Web search service
  └─ POST /search { query, mode, continuation? }
      └─ SearchProvider
          └─ InnerTube adapter
              └─ raw VideoCompact rows + renderer metadata
                  └─ deterministic Thai-aware ranker
                      └─ existing mapper/channel/live/embed pipeline
                          └─ YouTubeVideo response → room/queue
```

- `apps/api/src/modules/youtube/search-ranking.ts` ranks exact title phrases, token coverage, channel/description matches, karaoke/instrumental/backing/lyrics markers, useful duration, verified/view metadata, and negative live/Shorts/clip signals. Equal scores preserve provider order. The score is an ordering signal, not a calibrated probability or a claim that lyrics are available.
- `apps/api/src/modules/youtube/search-provider.ts` isolates the current InnerTube implementation behind a provider interface so a future official YouTube Data API adapter can be added without changing the route response.
- `apps/api/src/modules/youtube/search-result-cache.ts` stores completed first-page responses in a local 30-second, 100-entry cache. A cached page with a continuation is returned only while the existing in-memory continuation shell is active; otherwise the API refreshes from the provider. `postInnertube` remains the in-flight upstream deduplication layer.
- Queue insertion, play-now, list embed prefiltering, and queue advance keep their existing embeddability checks. Search ranking does not bypass YouTube restrictions and does not download or transform media.
- Local personalization already records play/queue selections; the ranker now gives an exact previously selected video a small ID-based preference while allowing a stronger current title match to win.

### Phase 2 limits

- Ranking is deterministic heuristic ordering and is not a guarantee that a video is truly karaoke, contains synchronized lyrics, or is authorized by its uploader.
- InnerTube remains an unofficial upstream transport with possible response-shape instability. The provider boundary allows migration later; this phase does not add a Data API key or attempt to bypass quota/rate limits.
- The cache is process-local and disposable, so a restart loses it. Redis remains the room and embed-playability store; no PostgreSQL data model is introduced in this phase.

## Phase 3 implementation — Singer-aware karaoke queue

Queue entries remain flat, `YouTubeVideo`-compatible objects. Runtime room items add:

- `queueItemId`: identity for one queue entry, distinct from the YouTube `video.id`.
- `singerName` and `singerDeviceId`: the participant label and server-bound device identity.
- `priority`: whether the host moved the item to the front.
- `queueMode`: room-level `fifo` (legacy/default) or `fair`.

`packages/room/src/karaoke-queue.ts` is the shared boundary for creation and migration.
New entries get a platform UUID; old entries are normalized with deterministic
`legacy:<room>:<collection>:<index>:<videoId>` IDs and `Guest` metadata. The room
normalizer applies this to current playback, active queue, and history, so old Redis
rooms and TV restore payloads remain readable. The client keeps `video.id` for active
duplicate prevention, while queue commands and web/TV list/focus keys use
`queueItemId` whenever it is present and only fall back to `videoId` for old clients.

FIFO preserves the stored order. Fair Queue keeps priority entries first, then rotates
singer groups round-robin without changing any singer's internal song order. Host
shuffle in Fair mode shuffles singer groups rather than individual songs, so it cannot
break that invariant. Queue advance schedules before embed checks and merges concurrent
adds by queue-item identity; skipped or unembeddable entries do not discard other
singers' remaining order.

The server derives singer/device identity from the joined participant record. Members
may add songs and remove their own queue items; hosts may remove any item, priority-move,
reorder, shuffle, clear, or change the queue mode. These checks run inside the existing
Redis `WATCH`/`MULTI` mutation boundary, not only in the UI. Reorder messages require a
complete unique queue-item ID set, and stale queue-item references do not silently fall
back to another video when an explicit ID was supplied.

Remote and TV surfaces show singer names for queue rows, current playback, and next-up
views. The host-only queue-mode selector is localized in English and Thai.
TV recovery and HTTP room snapshots carry queue metadata; the player remains the
existing YouTube iframe and no audio is downloaded, proxied, split, remixed, or
stitched.

### Phase 3 limits

- Singer identity is anonymous and device-scoped; the participant display name is the
  default singer label. There is no account-backed singer profile or per-song voting.
- The UI keeps the existing compact queue controls. Explicit server reorder support is
  present, but drag-and-drop and a visual queue editor are deferred.
- Queue metadata is bounded and normalized at the validator/server boundary. Legacy
  clients can continue using `videoId`, but they cannot address two same-video entries
  independently until they adopt `queueItemId`.
- Redis remains the live room store. PostgreSQL, billing, public network changes, and
  Oracle deployment were intentionally not touched in this phase.

## Phase 3 verification

| Check | Result |
| --- | --- |
| `bun run test` | Pass; 138 files / 766 tests |
| `bun run typecheck` | Pass; API + web |
| `bun run lint` | Pass; 13 workspace tasks |
| `bunx turbo run build --force` | Pass; API + web build, 17 static pages, TV verification OK |

The Fair Queue implementation and recovery paths have focused tests for legacy
normalization, queue-item identity, singer rotation, concurrent additions, permissions,
embed-skip/advance, TV restore, sanitization, and the Thai/English locale dictionaries.

## Phase 4 implementation — Guest data and party playlists

The live room remains Redis-backed. An opt-in PostgreSQL boundary now stores a
server-owned anonymous guest identity, saved favorites, bounded played/search
history, playlist metadata/items, and hashed share-link capabilities. The
`VKARA_PERSISTENT_USER_DATA` flag and `DATABASE_URL` must both be enabled before
the API opens this boundary; when the database is disabled or unavailable,
search, WebSocket rooms, queue mutation, and YouTube iframe playback continue
with the existing local-first fallback.

The web client hydrates the durable snapshot best-effort while preserving its
Zustand local store. Search rows can save favorites, settings can queue saved
favorites/history, and owner playlists can be created, filled from favorites,
queued, and shared through a no-store public read page. Shared playlist tokens
are returned only at creation time and only their SHA-256 hashes are stored.
YouTube media is never downloaded or proxied; only bounded metadata and external
watch/thumbnail references are persisted.

The private database compose overlay, migration command, backup/restore scripts,
health semantics, and rollback procedure are documented in
`docs/deploy/thai-karaoke-party-phase4.md`.

## Phase 6 implementation — browser-local AI singing score

Phase 6 adds an opt-in singing score for the remote device. The browser asks for
microphone access only after the user presses Start, estimates pitch with Web
Audio in memory, and compares the samples with an exact reference melody returned
by the API. Microphone audio is never uploaded, recorded, persisted, or sent to
the room. YouTube playback, queue state, and WebSocket commands remain unchanged.

```text
Remote browser
  ├─ GET /singing-score/reference/:videoId
  │    └─ API catalog loader (private, rights-confirmed JSON only)
  └─ Web Audio AnalyserNode
       └─ pitch samples in bounded memory
            └─ @vkara/singing-score pure scorer
                 └─ local score card: overall / pitch / timing / matched notes
```

The API route and Settings panel are independently gated. Both flags default to
off, and an absent, malformed, oversized, or unreadable catalog fails closed.
Only exact `videoId` matches are supported; the feature does not search for,
download, proxy, extract, or transform media from YouTube.

Operational setup, catalog validation, calibration, privacy behavior, and the
disable-first rollback procedure are documented in
`docs/deploy/thai-karaoke-party-phase6.md`.

### Phase 6 limits

- A reference melody is not generated automatically. An operator must provide a
  rights-confirmed catalog entry with bounded MIDI notes.
- The browser detector is an MVP monophonic pitch estimator. Background noise,
  harmony, percussion, microphone quality, browser scheduling, and latency can
  affect the result; the score is feedback, not an authoritative performance
  measurement.
- Calibration is a local latency offset from 0–500 ms and is not stored in the
  room or sent to other participants.
- The panel is currently exposed from device Settings. It is designed for a
  singer's phone or remote device while the TV continues playing YouTube.
- External mobile microphone/permission testing and enabling the feature in the
  Oracle production deployment remain separate release decisions.

## Operational guardrails

- Never commit real `.env` files or credentials.
- Do not expose Redis, PostgreSQL, or admin interfaces publicly.
- Do not alter existing Oracle/Cloudflare services until the actual VM, network, and running containers are inspected and the owner explicitly authorizes changes.
- Keep upstream attribution and YouTube legal disclaimers in the Thai documentation.
