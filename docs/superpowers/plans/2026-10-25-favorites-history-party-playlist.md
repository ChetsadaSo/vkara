# Thai Karaoke Party — Phase 4 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add durable guest favorites, search/singing history, and shared party playlists backed by private PostgreSQL, while preserving Redis live rooms and the YouTube iframe boundary. Remove the Vietnamese runtime UI locale and make default YouTube discovery vocal/lyrics-first.

**Architecture:** Keep Redis as the live-room source of truth. Add an opt-in PostgreSQL module in `apps/api` using parameterized SQL and forward-only migrations, with a no-op/disabled path so current deployments remain playable without a database. Resolve a server-owned anonymous guest identity from a hashed opaque cookie. Keep the existing `vkara_did` for room/device identity and associate it with the guest only as a non-authenticated convenience. Add user-data HTTP routes under `/user-data`; reuse the existing WebSocket `addVideo` flow for saved-playlist queue insertion. Keep the existing `general`/`karaoke` search contract, but make `general` vocal/lyrics-first and `karaoke` an explicit opt-in.

**Tech Stack:** Bun, TypeScript, Elysia, PostgreSQL via the smallest compatible SQL client, Redis/ioredis, Zod, Next.js, React, Zustand, Vitest, existing Docker Compose/Turborepo conventions.

**Spec:** `docs/superpowers/specs/2026-10-25-favorites-history-party-playlist-design.md`

## Execution constraints

- Work in the current checkout/branch `codex/release-oracle`; do not create a new worktree or branch.
- Do not deploy, restart, migrate, or alter Oracle Production during implementation.
- Keep the persistent-data feature flag off until database migration, backup/restore, and external QA evidence exist.
- Preserve the existing Redis room schema, WebSocket room behavior, room IDs, QR/TV/remote flow, TikTok behavior, and YouTube iframe-only playback boundary.
- Never download, extract, proxy, cache, remix, or transform YouTube audio/video. Store only bounded metadata and third-party URL references.
- Use `apply_patch` for source/document edits. Never commit secrets or real `.env` files.
- Every implementation task follows TDD: write a failing focused test, run it RED, implement the smallest change, run it GREEN, then run relevant regression tests.
- Vietnamese removal means the runtime/product UI locale and its user-facing route/copy. Do not mechanically replace technical `/vi/` thumbnail URL segments, YouTube `vi` caption codes, or arbitrary upstream fixture titles.
- Do not remove optional YouTube Vietnamese captions unless a separate product request explicitly requires it; the application UI will be Thai + English only.

## Review focus

- An absent or unavailable PostgreSQL service must never stop room join, YouTube search, queue mutation, WebSocket reconnect, or playback.
- Guest/share bearer tokens must be high entropy, stored only as hashes, absent from logs, revocable, bounded, and authorized server-side.
- Playlist owner/edit/view rules must be enforced in repository/API code, not only hidden UI controls.
- Playlist metadata must be refreshable and must never contain downloaded media.
- Existing local personalization must survive the rollout and be imported at most once per guest identity.
- Default search must prefer singer/lyrics/official audio or music-video results over karaoke/instrumental/backing/no-vocal results; explicit Karaoke mode remains opt-in and deterministic.
- Removing Vietnamese must not break Thai root routing, English routes, `/tv`, QR/share query parameters, or malformed locale-path handling.
- Schema migrations must be additive, rerunnable, indexed, and safe to roll back at the application-image level.

## File map

### Locale and search policy

- Modify: `apps/web/src/locales/client.ts`, `apps/web/src/locales/server.ts`, `apps/web/src/locales/en.ts`, `apps/web/src/locales/th.ts`
- Delete from runtime: `apps/web/src/locales/vi.ts`
- Modify: `apps/web/src/lib/locale-path.ts`, `apps/web/src/middleware.ts`, `apps/web/src/hooks/use-change-locale.ts`, locale metadata/SEO helpers, locale tests, and `apps/web/src/lib/llms-txt.ts`
- Modify: `packages/curated-playlists/src/schema.ts`, `packages/curated-playlists/src/index.ts`, catalog JSON, and catalog tests
- Modify: `apps/api/src/modules/youtube/search-ranking.ts`, `apps/api/src/modules/youtube/search-query.ts`, search tests, search UI copy, and search-provider tests where needed
- Modify: `docs/README.md`, `docs/DISCLAIMER.md`, `docs/architecture/thai-karaoke-party.md`, and the Phase 2 design note to record the supported locale and vocal-first policy

### Database and server data boundary

- Modify: `apps/api/package.json`, `bun.lock`, root `package.json`, `packages/env/src/server.ts`, `packages/env/src/flags.ts`, `packages/env/src/index.ts`, `.env.example`, and AIO environment examples
- Create: `db/migrations/0001_user_data.sql`, `db/migrations/README.md`, `apps/api/src/modules/user-data/db.ts`, `identity.ts`, `metadata.ts`, `repository.ts`, `permissions.ts`, `migrations.ts`, `types.ts`, and `index.ts`
- Create: `apps/api/src/plugins/user-data.plugin.ts` and `apps/api/src/user-data.ts` or the smallest equivalent route module
- Create: `packages/validators/src/user-data/http.ts`; modify validator exports and shared validator tests
- Modify: `apps/api/src/env.ts`, `apps/api/src/server.ts`, `apps/api/src/index.ts`, health reporting, and API test Redis/DB seams
- Create/modify: `scripts/db-migrate.ts`, `scripts/db-backup.sh`, `scripts/db-restore.sh`, and an opt-in private PostgreSQL Compose file/profile with no public port

### Web persistence and UI

- Create: `apps/web/src/services/user-data-api.ts`, `apps/web/src/store/userDataStore.ts`, and small identity/sync helpers
- Modify: `apps/web/src/services/client/api-client.ts` to use credentials for same-site identity cookies without breaking existing calls
- Modify: `apps/web/src/store/personalizationStore.ts`, `apps/web/src/store/searchStore.ts`, and player/queue actions to sync best-effort remote data
- Create: mobile/remote playlist list/editor/share components under `apps/web/src/components/playlists/`
- Modify: search result/video row actions, history surface, settings, navigation, and `apps/web/src/locales/en.ts`/`th.ts`
- Create/modify: web store, API client, playlist UI, share-token stripping, and queue-integration tests

### Live-room attribution and operations

- Modify: `apps/api/src/plugins/room-ws.plugin.ts`, `apps/api/src/modules/room/room-service.ts`, and the queue advance/start boundary to bind optional guest identity and record idempotent play events
- Modify: `docker-compose.yml` or add an opt-in `docker-compose.user-data.yml`; do not alter the existing Oracle tunnel or other services
- Create/modify: `docs/deploy/thai-karaoke-party-phase4.md` with migration, backup, health, restart, and rollback commands after verification

## Task 0: Baseline and safe working-tree checkpoint

**Files:**

- Test/verify: repository status, current branch, existing test/typecheck/lint/build commands
- Modify: none initially

- [ ] **Step 1: Verify the current checkout and production boundary**

  Confirm the working tree contains only the approved design document, the
  current branch is `codex/release-oracle`, and no production `.env`, Cloudflare
  credential, or deployment stack is in scope.

- [ ] **Step 2: Run the existing baseline checks**

  Run `bun run test`, `bun run typecheck`, `bun run lint`, and
  `bunx turbo run build --force`. Record exact counts/results in the phase
  ledger before changing implementation files.

- [ ] **Step 3: Commit the approved design and plan documents**

  ```bash
  git add docs/superpowers/specs/2026-10-25-favorites-history-party-playlist-design.md docs/superpowers/plans/2026-10-25-favorites-history-party-playlist.md
  git commit -m "docs(phase4): design guest data and party playlists"
  ```

## Task 1: Remove Vietnamese runtime UI and preserve Thai/English routing

**Files:**

- Modify: locale registries, middleware, locale paths, metadata, language switcher, llms text, docs index/legal links, curated playlist locale types/catalog
- Delete: `apps/web/src/locales/vi.ts` only after all imports and parity tests are removed
- Test: locale-path, locale dictionary, metadata, middleware, curated catalog, and recovery-label tests

**Interfaces:**

- Produces `AppLocale = 'th' | 'en'` and `SUPPORTED_LOCALES = 'th' | 'en'`.
- Thai remains `DEFAULT_APP_LOCALE`, public at `/` and `/th`; English remains `/en`.
- `/vi` and `/vi/<path>` redirect to the matching Thai path while retaining safe query parameters.
- `UiLocale` for curated playlists becomes `'th' | 'en'`.
- Existing caption-language values and YouTube thumbnail URL paths are not changed by locale routing.

- [ ] **Step 1: Write failing locale-removal tests**

  Assert Vietnamese is absent from runtime locale registries and language options;
  Thai root, `/th`, `/en`, and `/tv` still resolve; `/vi` redirects to Thai;
  nested room/query paths preserve their query string; malformed concatenated
  locale paths do not produce a Vietnamese route; English/Thai dictionary keys
  remain exact.

- [ ] **Step 2: Run focused tests to verify RED**

  ```bash
  bunx vitest run --config vitest.config.mts --project @vkara/web apps/web/tests/lib/locale-path.test.ts apps/web/tests/lib/locales.test.ts apps/web/tests/lib/seo-locale.test.ts
  bunx vitest run --config vitest.config.mts --project @vkara/curated-playlists packages/curated-playlists/tests/catalog.test.ts
  ```

- [ ] **Step 3: Remove the runtime Vietnamese locale**

  Update `next-international` client/server maps, locale path helpers,
  middleware, generated/static locale params, switcher, SEO/metadata and
  recovery labels. Add a safe redirect for old `/vi` links. Remove Vietnamese
  locale copy from product docs and generated `llms.txt` while preserving
  non-locale technical values and third-party content-language support.

- [ ] **Step 4: Update curated catalog locale validation**

  Reject `vi` catalog tags, update shipped catalog tags to `th`/`en`, and keep
  catalog ordering behavior deterministic for both supported locales.

- [ ] **Step 5: Run focused tests to verify GREEN**

  Re-run the commands above, then run existing recovery, metadata, route, and
  curated-playlist tests that mention locale behavior.

- [ ] **Step 6: Commit locale removal**

  ```bash
  git add apps/web/src packages/curated-playlists docs README.md
  git commit -m "feat(locale): remove Vietnamese runtime UI"
  ```

## Task 2: Make YouTube search vocal/lyrics-first by default

**Files:**

- Modify: `apps/api/src/modules/youtube/search-ranking.ts`, `search-query.ts`, related fixtures/tests, `apps/web/src/locales/en.ts`, `th.ts`, search header/help copy, and generated agent instructions
- Test: `apps/api/tests/modules/youtube/search-query.test.ts`, `search-ranking.test.ts`, provider/search route tests, and relevant web search tests

**Interfaces:**

- `general` mode sends the user's trimmed query unchanged; it never appends
  `karaoke` or `คาราโอเกะ`.
- `general` scoring adds vocal/lyrics signals and penalizes karaoke/no-vocal
  markers while preserving exact title/artist relevance and stable provider
  order.
- `karaoke` remains explicit opt-in; in that mode karaoke/instrumental markers
  are positive and the existing live/Shorts/clip penalties remain.
- `karaoke=0|1` URL commands remain backward compatible, with `0` as default.

- [ ] **Step 1: Write failing scoring tests**

  Add candidates for the same song where official audio/lyrics/singer results
  outrank karaoke, instrumental, backing-track, and no-vocal results in
  `general` mode. Assert explicit `karaoke` mode reverses the relevant marker
  preference, explicit query intent is not silently rewritten, and equal scores
  preserve provider order.

- [ ] **Step 2: Run focused search tests to verify RED**

  ```bash
  bunx vitest run --config vitest.config.mts --project @vkara/api apps/api/tests/modules/youtube/search-query.test.ts apps/api/tests/modules/youtube/search-ranking.test.ts
  ```

- [ ] **Step 3: Implement mode-specific marker scoring**

  Keep query expansion only for explicit Karaoke mode. Add bounded vocal,
  lyrics, official-audio/MV, karaoke, instrumental, backing-track, and
  no-vocal marker groups with Thai/English variants. Do not claim synchronized
  lyrics; reasons are internal ranking labels only.

- [ ] **Step 4: Update product copy without removing the explicit mode**

  Change default labels and voice/agent instructions to “find songs to sing”
  while keeping a clearly labelled optional Karaoke filter. Preserve URL command
  parsing and user-entered `karaoke` intent.

- [ ] **Step 5: Run focused and regression tests**

  Re-run search tests plus personalization, search-store, URL-command, and
  provider tests.

- [ ] **Step 6: Commit search policy**

  ```bash
  git add apps/api/src/modules/youtube apps/api/tests/modules/youtube apps/web/src packages/personalization docs
  git commit -m "feat(search): prefer sung lyrics videos over karaoke tracks"
  ```

## Task 3: Add configuration, PostgreSQL migrations, and private operations

**Files:**

- Modify: `apps/api/package.json`, `bun.lock`, root `package.json`, `packages/env/src/server.ts`, `packages/env/src/flags.ts`, `.env.example`, AIO env examples
- Create: `db/migrations/0001_user_data.sql`, `db/migrations/README.md`, `apps/api/src/modules/user-data/db.ts`, `migrations.ts`, `types.ts`, and database tests
- Create/modify: `scripts/db-migrate.ts`, backup/restore scripts, opt-in Compose PostgreSQL service/profile, and migration CI/test helper

**Interfaces:**

- New optional env: `DATABASE_URL`, `VKARA_PERSISTENT_USER_DATA`, metadata TTL,
  guest/history/playlist limits, and identity/share cookie configuration.
- Disabled or missing `DATABASE_URL` yields a no-op repository and no startup
  failure when the feature flag is off.
- Migration runner uses `schema_migrations`, a PostgreSQL advisory lock,
  forward-only numbered SQL, and a transaction per migration.
- Migration creates guest identities/devices, metadata, favorites, play/search
  history, playlists/items, and hashed share-link tables with required indexes
  and constraints.
- Compose PostgreSQL has a named volume, healthcheck, private network only,
  restart policy, and no host port mapping.

- [ ] **Step 1: Write failing configuration/migration tests**

  Assert env defaults are safe/off, invalid URLs/limits fail validation, SQL
  migration ordering is deterministic, migration checksums detect edits, and
  the private compose service has no public port.

- [ ] **Step 2: Run focused tests to verify RED**

  ```bash
  bunx vitest run --config vitest.config.mts --project @vkara/env packages/env/tests
  bunx vitest run --config vitest.config.mts apps/api/tests/modules/user-data
  ```

- [ ] **Step 3: Add the smallest PostgreSQL client and env boundary**

  Add a Bun-compatible SQL client, parse the optional database URL and flag,
  expose typed limits, and keep feature-off imports side-effect free. Never
  print the database URL or cookie secret.

- [ ] **Step 4: Add the first forward-only migration**

  Implement all tables and indexes from the approved design, use explicit
  `timestamptz`/UUID/JSONB types, enforce `view|edit` and search-mode checks,
  and ensure playlist reorder can be transactional without position collisions.

- [ ] **Step 5: Add migration/backup/restore commands and private Compose**

  Add explicit operator commands for migrate, compressed `pg_dump`, restore to
  a new target, and verification. Keep PostgreSQL off the public Cloudflare
  route and do not modify the existing tunnel stack.

- [ ] **Step 6: Run migration tests against disposable PostgreSQL when available**

  Apply and rerun migrations, inspect constraints/indexes, create rows for each
  relationship, restore a dump, and verify row counts/health. If the local
  Docker/PostgreSQL runtime is unavailable, keep the test and report the
  unexecuted integration check explicitly rather than claiming it passed.

- [ ] **Step 7: Commit the database foundation**

  ```bash
  git add apps/api/package.json bun.lock package.json packages/env .env.example db scripts docker-compose.user-data.yml
  git commit -m "feat(data): add private PostgreSQL migrations for guest data"
  ```

## Task 4: Implement guest identity, metadata repository, permissions, and HTTP routes

**Files:**

- Create: `apps/api/src/modules/user-data/identity.ts`, `metadata.ts`, `repository.ts`, `permissions.ts`, `index.ts`, and `apps/api/src/plugins/user-data.plugin.ts`
- Create/modify: `packages/validators/src/user-data/http.ts`, exports, validator tests, API route tests
- Modify: `apps/api/src/server.ts`, `apps/api/src/env.ts`, health reporting, logger redaction, and API test seams

**Interfaces:**

- `resolveGuestIdentity(request, response)` creates/resolves `vkara_identity`
  and updates last-seen without exposing raw tokens.
- Repository methods are identity-scoped and parameterized: favorite upsert/
  delete/list, history append/list/frequently-sung/clear, search-history upsert/
  list/delete, playlist CRUD/items/reorder, share create/revoke/resolve.
- Metadata upsert validates a bounded `YouTubeVideo` snapshot and refreshes
  stale metadata without storing media.
- Permission resolver returns `owner`, `view`, `edit`, or `denied`; share tokens
  are accepted only for the requested playlist and scope.
- Routes are under `/user-data`, use bounded Zod schemas/cursors, set
  `Cache-Control: no-store` for token resolution, and return non-fatal disabled
  responses when the feature flag is off.

- [ ] **Step 1: Write failing identity/repository/route tests**

  Cover cookie creation/rotation, hash-only storage, no raw token logging,
  identity isolation, idempotent favorites/history/search writes, frequently
  sung aggregation, playlist ownership/edit/view rules, reorder atomicity,
  share expiry/revocation, metadata refresh fallback, bounded inputs, and
  disabled-mode behavior.

- [ ] **Step 2: Run focused tests to verify RED**

  ```bash
  bunx vitest run --config vitest.config.mts --project @vkara/api apps/api/tests/modules/user-data apps/api/tests/user-data-routes.test.ts
  ```

- [ ] **Step 3: Implement identity and safe request context**

  Use cryptographically random opaque bytes, hash before database writes,
  configure `HttpOnly`/`SameSite`/`Secure` attributes by environment, redact
  cookie/share/database values from logs, and keep room/search paths usable
  when resolution fails.

- [ ] **Step 4: Implement repository methods and metadata rules**

  Use prepared/parameterized SQL only. Upsert metadata before favorites,
  history, or playlist items; return stale snapshots while refresh is bounded
  and best-effort; enforce per-identity limits in the repository rather than
  trusting UI requests.

- [ ] **Step 5: Implement Elysia routes and health status**

  Mount the plugin without changing existing root YouTube routes. Make health
  report PostgreSQL only when enabled/configured and distinguish disabled,
  healthy, and unavailable without making `/health` lie about Redis.

- [ ] **Step 6: Run focused tests to verify GREEN**

  Re-run route/repository tests, existing API health tests, and the full API
  project suite.

- [ ] **Step 7: Commit the server data boundary**

  ```bash
  git add apps/api/src packages/validators/src packages/validators/tests apps/api/tests
  git commit -m "feat(api): add guest user-data and playlist routes"
  ```

## Task 5: Connect local personalization and live-room play attribution

**Files:**

- Create: `apps/web/src/services/user-data-api.ts`, `apps/web/src/store/userDataStore.ts`, and sync/identity helpers
- Modify: `apps/web/src/services/client/api-client.ts`, `apps/web/src/store/personalizationStore.ts`, `searchStore.ts`, web env, and relevant components
- Modify: `apps/api/src/plugins/room-ws.plugin.ts`, `apps/api/src/modules/room/room-service.ts`, room playback/advance boundary, and WS identity tests

**Interfaces:**

- Web API calls use credentials for the guest cookie and remain no-op/fallback
  when the flag is disabled or the API fails.
- Existing local search/recent history imports once, is bounded/deduplicated,
  and does not block initial search/player rendering.
- Remote hydration merges server state into the local store without clearing
  newer local entries; subsequent writes are optimistic and retried.
- WS connections optionally bind the guest identity from the upgrade cookie;
  queue/play attribution never trusts a client-supplied identity.
- Starting an attributed queue item records one idempotent `play_history` event;
  reconnects and duplicate playback notifications do not double-count it.

- [ ] **Step 1: Write failing sync/attribution tests**

  Test credentials, first-import marker, local/server merge, offline fallback,
  identity isolation, WS cookie binding, missing-cookie compatibility, and
  exactly-once play-history recording across replay/reconnect paths.

- [ ] **Step 2: Run focused tests to verify RED**

  ```bash
  bunx vitest run --config vitest.config.mts --project @vkara/web apps/web/tests/store/user-data-store.test.ts apps/web/tests/services/user-data-api.test.ts
  bunx vitest run --config vitest.config.mts --project @vkara/api apps/api/tests/modules/user-data/room-attribution.test.ts
  ```

- [ ] **Step 3: Implement web bootstrap and graceful sync**

  Add a small store/service boundary, preserve existing local storage, import
  only once, hydrate remote data, and make failures visible as non-blocking
  state rather than thrown errors from search/player flows.

- [ ] **Step 4: Bind optional identity at WebSocket upgrade**

  Read the API cookie in the upgrade path, attach only the resolved internal
  identity to connection state, associate the existing device ID, and leave
  room behavior unchanged when PostgreSQL is disabled/unavailable.

- [ ] **Step 5: Record server-owned play events**

  Record the song when the attributed queue item becomes `playingNow`, use a
  stable event key, and ensure failed metadata writes do not roll back room
  playback or cause a WebSocket error.

- [ ] **Step 6: Run focused and regression tests**

  Re-run sync/attribution tests plus existing room, WebSocket, personalization,
  persisted-storage, and playback tests.

- [ ] **Step 7: Commit sync and history integration**

  ```bash
  git add apps/web/src apps/web/tests apps/api/src/plugins/room-ws.plugin.ts apps/api/src/modules/room apps/api/tests
  git commit -m "feat(data): sync guest history and attribute played songs"
  ```

## Task 6: Implement Favorites, playlists, sharing, and add-all-to-queue UI

**Files:**

- Create: `apps/web/src/components/playlists/playlist-list.tsx`, editor/share/item components, and focused helpers
- Modify: search result/video row action components, history components, mobile/remote navigation, settings, and `apps/web/src/locales/en.ts`/`th.ts`
- Modify: user-data API/store integration and existing queue action hook
- Test: playlist UI/store/API tests, share-link handling, permission display, and queue integration

**Interfaces:**

- Favorite toggle is available from search/history rows and is optimistic with
  a local fallback.
- Remote/mobile playlist UI supports create/rename/delete, add from search or
  history, remove/reorder items, share-link creation/revocation, and view/edit
  state.
- Share URLs are resolved once, stripped from browser history immediately, and
  never rendered into logs or analytics payloads.
- “Add all to queue” loads ordered, refreshed metadata and submits existing
  `addVideo` WebSocket actions with bounded concurrency, showing added/skipped
  counts. It never bypasses duplicate or embeddability checks.
- TV/player layout stays focused on playback; playlist editing is remote-first.

- [ ] **Step 1: Write failing UI/store tests**

  Cover favorite toggle, playlist CRUD state, add-from-search/history, owner vs
  view/edit controls, share-token URL stripping, stale metadata display, and
  add-all queue success/skip/error counts.

- [ ] **Step 2: Run focused tests to verify RED**

  ```bash
  bunx vitest run --config vitest.config.mts --project @vkara/web apps/web/tests/store/user-data-store.test.ts apps/web/tests/components/playlists apps/web/tests/lib/playlist-share.test.ts
  ```

- [ ] **Step 3: Implement the store and remote-first UI**

  Keep components small, use existing remote overlays/queue actions, add only
  the necessary Thai/English strings, and make disabled/unavailable data paths
  render a useful empty/offline state.

- [ ] **Step 4: Implement share-link permission flows**

  Owner controls create/revoke; view links cannot mutate; edit links can rename
  or modify items but cannot delete the playlist or manage links. Fail closed on
  invalid/expired/revoked tokens.

- [ ] **Step 5: Implement add-all queue integration**

  Reuse the existing YouTube video validator, queue action, room readiness, and
  server embed checks. Do not add a media-processing or direct database-to-Redis
  shortcut in this task.

- [ ] **Step 6: Run focused and browser-build tests**

  Re-run playlist/UI tests plus existing remote, queue, search, history,
  persisted-storage, and localization tests.

- [ ] **Step 7: Commit the user-facing Phase 4 slice**

  ```bash
  git add apps/web/src apps/web/tests
  git commit -m "feat(web): add guest favorites and party playlists"
  ```

## Task 7: Documentation, operational verification, and release readiness

**Files:**

- Modify/create: `docs/architecture/thai-karaoke-party.md`, `docs/deploy/thai-karaoke-party-phase4.md`, `README.md`, `.env.example`, Compose/backup documentation
- Test: full repository suite, migration/backup checks, production build

- [ ] **Step 1: Run all required verification**

  Run in order:

  ```bash
  bun run test
  bun run typecheck
  bun run lint
  bunx turbo run build --force
  ```

  Expected: all exit 0. Record exact test counts and build artifacts.

- [ ] **Step 2: Run a disposable end-to-end data check**

  Start only the opt-in private PostgreSQL/Redis/API stack, run migrations,
  bootstrap two guest identities, create a playlist, exercise view/edit/revoke,
  import local data, add songs, add all to a live queue, restart containers,
  confirm persistence, take a dump, restore to a new target, and verify health.
  Keep the existing production/tunnel stack untouched.

- [ ] **Step 3: Review security and compatibility**

  Confirm no raw cookies/tokens/database URLs in logs, no public DB port, no
  Vietnamese runtime locale, `/vi` redirect behavior, Thai/English parity,
  vocal-first ranking, explicit Karaoke opt-in, YouTube iframe-only playback,
  and room behavior when the feature flag is off.

- [ ] **Step 4: Update architecture and handoff notes**

  Record schema version, feature flags, migration/backup/restore commands,
  health interpretation, rollback tag procedure, known limits, and tests. Do
  not claim Oracle/Cloudflare deployment or external mobile QA for this phase.

- [ ] **Step 5: Commit the verified documentation**

  ```bash
  git add docs README.md .env.example docker-compose.yml docker-compose.user-data.yml scripts
  git commit -m "docs(phase4): document guest data operations and rollback"
  ```

- [ ] **Step 6: Final self-review before any deployment decision**

  Inspect the complete diff against the approved design and this plan. Confirm
  no production image, Oracle container, tunnel, DNS, Redis data, or public port
  was modified. Record deferred issues explicitly. Production deployment is a
  separate release decision after QA evidence, not an automatic result of this
  plan.

## Deferred or intentionally skipped

- Account signup/OAuth/password recovery and guest-to-account merge UI.
- Batch WebSocket playlist import; the first version uses existing bounded
  `addVideo` actions and reports partial skips.
- Per-song voting, collaborative simultaneous editing conflict resolution, and
  cross-browser guest recovery after cookie loss.
- Removal of YouTube Vietnamese caption support or technical `/vi/` URL segments.
