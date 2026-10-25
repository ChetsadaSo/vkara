# Thai Karaoke Party — Favorites, History, and Party Playlists

**Date:** 2026-10-25  
**Scope:** Phase 4 — durable guest data and party playlist sharing  
**Status:** Approved direction; implementation plan pending

## Intent

Add durable personal karaoke data without changing the Redis-backed live-room
contract or forcing a user to create an account. A guest should be able to save
favorites, retain search and singing history, create a playlist, share it, and
let another guest view or edit it. The data model must leave a clean path for
linking the guest identity to an account in a later phase.

The product surface for this installation is Thai-first with English as the
only secondary UI locale. Vietnamese UI/locale support is removed. YouTube
caption-language identifiers and thumbnail URL segments such as `/vi/` are
third-party/content or technical values, not UI locales, and are not renamed or
deleted as part of this product change.

The existing YouTube iframe remains the only playback boundary. The system will
store references and refreshable metadata only; it will not download, proxy,
extract, cache, or transform YouTube audio/video.

## Current baseline

- `apps/api` is Bun + Elysia and currently has no PostgreSQL client, ORM, SQL
  migration runner, or database health check.
- Redis stores live room snapshots, queue/history state, participant state, and
  disposable YouTube/cache data. It remains the source of truth for a live
  room.
- The browser already has an anonymous `vkara_did` device identity used by the
  WebSocket room flow. Personalization (`searchHistory`, channel scores, and
  recent selected videos) is currently Zustand state persisted in
  `localStorage`.
- The API's HTTP routes are mounted at the existing root paths such as
  `/search`, `/playlist`, and `/check-embeddable`. New durable-data routes will
  live under `/user-data` so they do not collide with the YouTube contract.
- The production image is already deployed separately. Phase 4 work remains on
  the current development branch and must not change the running production
  image or its database (there is no production Phase 4 database yet).

## Goals

- Add PostgreSQL as a private, independently persistent data boundary.
- Create a server-owned anonymous guest identity without forced signup.
- Persist favorites, played/singing history, frequently sung aggregates, and
  search history.
- Create, rename, edit, delete, and reorder user-owned party playlists.
- Add songs to playlists from search results and persisted history.
- Share playlists with revocable view or edit links; never store raw share tokens.
- Allow an entire saved playlist to be added to the current karaoke queue while
  preserving the existing server-side embed and queue checks.
- Preserve existing local data during rollout through a one-time idempotent
  local-to-guest import.
- Keep the web usable if the persistent-data service is disabled or temporarily
  unavailable: local personalization and live-room playback must continue.
- Add additive migrations, indexes, health checks, and documented backup/
  restore procedures suitable for the ARM64 Oracle VM.
- Leave a nullable account-link boundary for a future account/auth phase.
- Remove Vietnamese from the runtime UI locale registry, locale switcher,
  generated routes, and public app copy. Existing `/vi` links redirect to the
  Thai route rather than rendering a Vietnamese UI.
- Make normal YouTube discovery vocal/lyrics-first: prefer a real singer,
  lyrics, official audio, or music-video results. Karaoke, instrumental,
  backing-track, and no-vocal results are fallback candidates unless the user
  explicitly enables Karaoke mode or includes an explicit karaoke intent.

## Non-goals

- No signup, password login, OAuth provider, email collection, or account UI in
  this phase.
- No change to room IDs, room locks, host permissions, WebSocket playback sync,
  or Redis room serialization.
- No replacement of the existing YouTube search/provider pipeline.
- No removal of YouTube's optional Vietnamese caption track support; that is a
  content-language feature, not the Vietnamese application locale.
- No storage of YouTube audio, video, thumbnails, or media files in PostgreSQL.
  Thumbnail and watch URLs remain third-party URLs in metadata snapshots.
- No AI worker, melody scoring, uploads, local audio playback, voting, billing,
  or public database/admin port.
- No destructive down migration or automatic database reset.

## Approved product changes

### Runtime locale policy

The supported UI locales become `th | en`, with Thai remaining the default at
`/` and `/th`, and English at `/en`. The old Vietnamese dictionary, runtime
locale map, locale switcher entry, curated-playlist locale type, Vietnamese
metadata/copy, and Vietnamese-only route behavior are removed from the app.
The middleware handles `/vi` and nested `/vi/...` links with a permanent-safe
redirect to the matching Thai path so existing QR/bookmark links do not become
dead pages. Non-UI technical strings containing `vi` (YouTube thumbnail paths,
caption language codes, test fixture titles, or upstream documentation) are
not mechanically replaced.

### YouTube discovery policy

The default search intent is a sung song, not a backing track. The API keeps
the existing `general`/`karaoke` contract for compatibility, but `general`
does not append `karaoke` or `คาราโอเกะ` to the upstream query. Its scorer gives
positive weight to title/artist matches plus `lyrics`, `เนื้อเพลง`, `official
audio`, `official music video`, and singer/artist/channel relevance. It gives
negative weight to `karaoke`, `คาราโอเกะ`, `instrumental`, `backing track`,
`ดนตรีล้วน`, `ไม่มีเสียงร้อง`, and equivalent no-vocal markers.

Explicit Karaoke mode remains available as an opt-in. In that mode, karaoke
and instrumental markers become positive signals, while unrelated live/Shorts/
clip results remain penalized. A query that explicitly contains karaoke intent
must not be silently rewritten into a vocal-only query. “Lyrics” is only a
ranking signal; it is never a claim that synchronized lyrics are present.

The web copy changes from “karaoke search by default” to “find songs to sing”
and keeps a clearly labelled optional Karaoke filter. URL command compatibility
for `karaoke=0|1` is retained; the default value remains off.

## Approaches considered

### A. Guest-first PostgreSQL boundary — chosen

The API issues a high-entropy anonymous identity cookie and stores only its
hash. Every durable-data request resolves that identity server-side. A nullable
future `account_id` on the identity record allows a later account-link flow.
Playlist share links use separate high-entropy, revocable tokens with hashed
storage and explicit `view`/`edit` scopes.

This satisfies the no-forced-signup requirement, works across refreshes, keeps
authorization on the server, and avoids adding an auth provider before the
product has validated the party workflow.

### B. Account-first authentication — rejected for Phase 4

This would make ownership and cross-device access straightforward, but adds
OAuth/password flows, secret management, recovery UX, and failure modes that
are not required for a guest karaoke party.

### C. Browser local-first with a later sync service — rejected

This is the smallest immediate code change, but data does not follow the guest
between devices and there is no trustworthy owner boundary for playlist sharing
or edit rights.

## Chosen design

### 1. Identity and cookies

The API adds an identity bootstrap endpoint. On first use it creates a random
opaque token, stores only a cryptographic hash of that token, and sets a
`vkara_identity` cookie. The cookie is `HttpOnly`, `SameSite=Lax`, `Secure` in
production, bounded to the API/application path, and has a one-year maximum
age. Raw tokens are never logged or persisted.

The existing `vkara_did` remains the room/device identity and continues to be
sent in WebSocket messages. During identity bootstrap and WebSocket join, the
API may associate that device ID with the guest identity in an
`identity_devices` table. The association is not used as a bearer credential;
the signed/opaque identity cookie is the authorization boundary.

The WebSocket upgrade reads the same identity cookie when available and binds
the resolved identity to the connection. This allows the server to attribute a
queue item and a song that starts playing to the guest that submitted it
without trusting a client-supplied user ID. If an old client has no identity
cookie, live-room behavior remains unchanged and durable attribution is simply
omitted for that action.

Identity resolution is intentionally best-effort for the live-room path. A
database outage must not prevent joining a room, searching YouTube, or playing
the queue.

### 2. PostgreSQL data model

The first migration uses ordinary parameterized SQL rather than an ORM. This
keeps the schema visible, minimizes ARM64 runtime overhead, and makes backup and
restore operationally explicit.

#### `guest_identities`

- `id uuid primary key`
- `token_hash bytea/text unique not null`
- `account_id uuid null` — reserved for a future account-link migration
- `created_at timestamptz not null`
- `last_seen_at timestamptz not null`

The token hash is indexed uniquely. No raw cookie value or browser fingerprint
is stored.

#### `identity_devices`

- `identity_id uuid not null references guest_identities(id) on delete cascade`
- `device_id text not null`
- `first_seen_at timestamptz not null`
- `last_seen_at timestamptz not null`
- primary key `(identity_id, device_id)`

An index on `device_id` supports the current anonymous device migration without
making device IDs an authentication mechanism.

#### `media_metadata`

- `id uuid primary key`
- `provider text not null default 'youtube'`
- `provider_video_id text not null`
- `title text not null`
- `url text not null`
- `duration_seconds integer not null default 0`
- `duration_formatted text not null default '0:00'`
- `channels jsonb not null default '[]'`
- `thumbnails jsonb not null default '[]'`
- `is_live boolean not null default false`
- `source text null`
- `metadata_fetched_at timestamptz not null`
- `created_at timestamptz not null`
- `updated_at timestamptz not null`
- unique `(provider, provider_video_id)`

This is a small metadata snapshot, not a media store. The API validates field
lengths and allowed provider values before writing it. URLs remain references
to YouTube resources; no image/audio/video bytes are copied.

#### `favorites`

- `identity_id uuid not null references guest_identities(id) on delete cascade`
- `media_id uuid not null references media_metadata(id) on delete cascade`
- `created_at timestamptz not null`
- primary key `(identity_id, media_id)`

An index on `(identity_id, created_at desc)` supports the favorites list.

#### `play_history`

- `id uuid primary key`
- `identity_id uuid not null references guest_identities(id) on delete cascade`
- `media_id uuid not null references media_metadata(id) on delete cascade`
- `room_id text null`
- `queue_item_id text null`
- `played_at timestamptz not null`

Indexes:

- `(identity_id, played_at desc)` for recent singing history
- `(identity_id, media_id, played_at desc)` for frequently sung counts

The service records a play when an attributed queue item starts playback (and
keeps an idempotency key derived from room/queue item/current playback event so
reconnects do not multiply the same event). It may also accept an explicit
client play event for legacy clients, but the server ignores client-supplied
identity and timestamp fields.

#### `search_history`

- `identity_id uuid not null references guest_identities(id) on delete cascade`
- `normalized_query text not null`
- `display_query text not null`
- `mode text not null` — `general` or `karaoke`
- `search_count integer not null default 1`
- `last_searched_at timestamptz not null`
- primary key `(identity_id, normalized_query, mode)`

An index on `(identity_id, last_searched_at desc)` supports recent suggestions.
The upsert increments `search_count` and preserves the most recent display
spelling.

#### `playlists`

- `id uuid primary key`
- `owner_identity_id uuid not null references guest_identities(id)`
- `name text not null`
- `description text not null default ''`
- `created_at timestamptz not null`
- `updated_at timestamptz not null`
- `deleted_at timestamptz null`

An index on `(owner_identity_id, updated_at desc)` supports the owner list.
Deletion is a soft delete at the API boundary and cascades item/share access in
the same transaction when the owner explicitly deletes the playlist.

#### `playlist_items`

- `id uuid primary key`
- `playlist_id uuid not null references playlists(id) on delete cascade`
- `media_id uuid not null references media_metadata(id) on delete cascade`
- `position integer not null`
- `added_by_identity_id uuid not null references guest_identities(id)`
- `created_at timestamptz not null`
- unique `(playlist_id, media_id)`
- unique `(playlist_id, position)`

The unique media constraint keeps duplicate songs from filling a party list;
reordering uses a transaction and temporary position range to avoid collisions.

#### `playlist_share_links`

- `id uuid primary key`
- `playlist_id uuid not null references playlists(id) on delete cascade`
- `token_hash bytea/text unique not null`
- `permission text not null` — `view` or `edit`
- `created_by_identity_id uuid not null references guest_identities(id)`
- `created_at timestamptz not null`
- `expires_at timestamptz null`
- `revoked_at timestamptz null`

The owner can create and revoke links. The raw token is returned once in the
creation response and is never logged or stored. A view link can read and
enqueue; an edit link can add/remove/reorder items and rename the playlist but
cannot delete the playlist or create/revoke other links.

### 3. Metadata freshness

When a video is first saved, the request stores the existing `YouTubeVideo`
metadata snapshot. On reads, a snapshot older than the configured refresh TTL
(default seven days) is returned with a stale marker and scheduled for a
bounded refresh through the existing YouTube metadata path. A refresh failure
does not delete the saved reference or make the playlist unreadable. The
refresh path updates metadata only and never downloads media.

The database stores provider ID, title, channel/thumbnail URL references, and
playability-neutral metadata needed to render a saved row. It does not promise
that an old YouTube video is still available or embeddable; queue insertion
reuses the current server-side embeddability check.

### 4. API contract

Routes are grouped under `/user-data`. All routes resolve the identity from the
cookie and reject spoofed identity IDs. The exact Elysia route schemas will be
implemented in `packages/validators` and shared with the web client.

#### Bootstrap and import

- `GET /user-data/identity` — establish/refresh the guest cookie and return
  capability flags plus an opaque client session indicator; never return the
  cookie secret.
- `POST /user-data/import-local` — idempotently import bounded local search and
  selected-video history during first hydration. The server deduplicates by
  `(identity, type, source key)` and caps total rows.

#### Favorites and history

- `GET /user-data/favorites?limit=&cursor=`
- `PUT /user-data/favorites/:provider/:videoId` with validated metadata
- `DELETE /user-data/favorites/:provider/:videoId`
- `GET /user-data/history?limit=&cursor=`
- `DELETE /user-data/history`
- `GET /user-data/frequently-sung?limit=`
- `POST /user-data/history/events` for legacy/client playback events
- `GET /user-data/search-history?limit=`
- `PUT /user-data/search-history` with query and mode
- `DELETE /user-data/search-history/:encodedQuery`
- `DELETE /user-data/search-history`

Writes are idempotent where possible. List endpoints use bounded limits and
opaque cursors rather than unbounded offsets.

#### Playlists and sharing

- `GET /user-data/playlists`
- `POST /user-data/playlists`
- `GET /user-data/playlists/:playlistId`
- `PATCH /user-data/playlists/:playlistId`
- `DELETE /user-data/playlists/:playlistId`
- `POST /user-data/playlists/:playlistId/items`
- `DELETE /user-data/playlists/:playlistId/items/:itemId`
- `POST /user-data/playlists/:playlistId/reorder`
- `POST /user-data/playlists/:playlistId/share-links`
- `DELETE /user-data/playlists/:playlistId/share-links/:shareId`
- `GET /user-data/shared-playlists/:shareToken`

The shared-playlist read response contains a short-lived access capability for
subsequent item operations, or the web client sends the original share token in
an authorization header. The implementation must strip the token from browser
history after resolving a share URL and set `Cache-Control: no-store` on token
responses.

The existing `addVideo` WebSocket command remains the queue insertion primitive.
For a saved playlist, the web client fetches the ordered, refreshed metadata
and submits each item through the existing add path, reporting added/skipped
counts. This preserves server-side duplicate and embeddability checks and avoids
coupling the database repository to Redis room mutation. A later optimization
may add a batch WebSocket command without changing the stored playlist model.

### 5. Authorization rules

- Owner identity: full playlist/item/share management.
- View share: read playlist and request queue additions; no mutation.
- Edit share: read, add/remove/reorder items, and rename description/name; no
  delete or share-link management.
- Private playlist: owner only.
- Revoked or expired links fail closed.
- Favorites/history/search history are identity-private and never accessible by
  a playlist share token.
- All IDs, names, query strings, metadata arrays, item counts, page sizes, and
  share expiration values are bounded at the Zod/API boundary and rechecked in
  repository methods.

### 6. Web integration and graceful degradation

The existing local stores remain the immediate UI cache and offline fallback.
When the persistent-data feature flag is enabled:

1. The web bootstraps `/user-data/identity` before the first durable-data read.
2. Existing bounded local search/recent data is imported once, using a local
   migration marker and an idempotent server endpoint.
3. Remote state hydrates favorites/history/search history/playlists.
4. New writes update local state immediately and sync in the background.
5. A failed sync records a non-blocking warning, keeps local state, and retries
   with backoff; it never blocks search, queue, WebSocket reconnect, or YouTube
   playback.

New playlist UI will be accessible from the remote/mobile surface first. It
will include create/rename/delete, add from search/history, ordered items,
share-link creation/revocation, and an “add all to queue” action. The TV player
does not need a personal playlist editor.

The feature is controlled by `VKARA_PERSISTENT_USER_DATA` on the API and the
corresponding public web flag. The default remains off until the database,
migrations, backup, and external QA are complete.

### 7. Migrations and operations

Migrations live in a versioned `db/migrations/` directory and are applied by a
small API CLI using a `schema_migrations` table and a PostgreSQL advisory lock.
Each migration is forward-only, transactional where PostgreSQL permits, and
safe to run repeatedly. The API startup does not silently drop or rewrite
production data; deployment runs migrations as an explicit release step before
enabling the feature flag.

The Oracle compose stack will later add a private PostgreSQL service with:

- a named persistent volume;
- no host/public port mapping;
- a health check and `restart: unless-stopped`;
- a database URL available only to the API container;
- resource limits sized for the existing ARM64 VM;
- Redis and PostgreSQL excluded from the Cloudflare public route.

Required operator commands will be documented and tested against a disposable
database:

- apply migrations;
- create a compressed `pg_dump` backup;
- restore to a new database/volume and verify row counts and health;
- roll back the application image while retaining the additive schema.

No application endpoint will expose backup, restore, SQL, Redis, or admin
operations.

### 8. Security and privacy boundaries

- Use parameterized SQL only; no string-built queries from names, IDs, or share
  tokens.
- Hash identity/share bearer tokens with a modern keyed hash or SHA-256 over
  high-entropy random bytes; compare hashes server-side and do not log tokens.
- Set secure cookie attributes and credentialed CORS only for configured web
  origins.
- Rate-limit identity bootstrap, import, share creation, and playlist writes by
  identity plus IP.
- Cap history retention and playlist/item counts in configuration; provide
  clear-all operations for the guest identity.
- Do not use device IDs, IP addresses, or browser fingerprints as account
  credentials.
- Treat YouTube titles, channel names, URLs, and thumbnails as untrusted text;
  render through the existing escaped React path.

## Testing strategy

- Pure tests for identity token generation/verification, cookie policy, metadata
  normalization, limits, permission decisions, share-token scope, and cursor
  encoding.
- Migration tests that apply all SQL files in order to a disposable PostgreSQL
  instance, rerun them, and verify indexes/constraints.
- Repository tests with a fake/transactional database for idempotent upserts,
  favorite/history/search-history queries, playlist reorder, share revoke, and
  stale metadata behavior.
- API route tests for guest bootstrap, authorization failures, bounded inputs,
  graceful disabled mode, and no raw token in logs/responses after creation.
- Web tests for local import-once, optimistic fallback, remote hydration,
  favorite toggles, playlist editor actions, share-link stripping, and adding
  all items through the existing queue action.
- Full required checks before the phase is considered complete:
  `bun run test`, `bun run typecheck`, `bun run lint`, and
  `bunx turbo run build --force`.
- External QA remains separate: verify production only after an explicit,
  tested release image and a reversible migration/rollback procedure exist.

## Rollout and rollback

1. Ship schema and repository code with the feature flag off.
2. Start a private PostgreSQL service in a non-production/dev stack and run
   migrations plus integration tests.
3. Enable the flag for a controlled environment, verify guest identity,
   playlist sharing, queue insertion, restart persistence, and backup restore.
4. Build a versioned image and document the exact release/rollback tag before
   any production deployment.

If Phase 4 must be rolled back, disable the web/API flag and run the previous
application image. Existing PostgreSQL data is retained; no down migration is
needed for the additive first release. Redis live rooms are not rewritten by
the feature flag rollback.

## Known limits after this phase

- Guest data follows the identity cookie, not a person across browsers or
  cleared cookies. Account linking is intentionally deferred.
- Share links are bearer capabilities; anyone possessing an edit link can edit
  until it is revoked or expires.
- Metadata can become stale or unavailable when YouTube changes/removes a
  video; the saved reference remains but queue insertion still rechecks
  embeddability.
- The first implementation may enqueue saved playlist items sequentially; a
  future batch command can improve atomicity and latency.
- Persistent data is best-effort while the feature flag is disabled or
  PostgreSQL is unavailable; live karaoke remains Redis-backed and independent.
