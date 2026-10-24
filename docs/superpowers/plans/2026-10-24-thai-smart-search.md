# Thai Smart Karaoke Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add deterministic Thai-aware YouTube karaoke query expansion and API-side ranking while preserving provider pagination, embed safety, and the existing room/player contracts.

**Architecture:** Keep the current InnerTube transport behind a small `SearchProvider` interface. Expand only the initial Karaoke query, rank raw `VideoCompact` rows using title/channel/description/duration/live/Shorts/metadata signals, then pass the ordered rows through the existing mapping and embed pipeline. Cache completed first-page responses in a bounded in-memory cache and keep existing in-flight InnerTube deduplication and queue embed checks.

**Tech Stack:** Bun, TypeScript, Elysia, youtubei/InnerTube, Redis/ioredis already in the API, Vitest, Zustand, `@vkara/personalization`, Zod.

**Spec:** `docs/superpowers/specs/2026-10-24-thai-smart-search-design.md`

## Global Constraints

- Do not download, proxy, extract, transform, or remix YouTube audio.
- Do not add an LLM, paid search API, YouTube Data API key, or new dependency in this phase.
- Preserve YouTube iframe playback, room IDs, queue behavior, WebSocket contracts, QR/remote flows, English/Vietnamese/Thai locales, and TikTok search behavior.
- Use the existing InnerTube request path and its rate limits; do not issue multiple query variants per search.
- Keep list embed prefiltering feature-flagged and keep server-side queue/play embeddability checks.
- Keep the first-page cache bounded, short-lived, disposable, and local to the API process.
- Every changed phase must pass `bun run test`, `bun run typecheck`, `bun run lint`, and `bunx turbo run build --force`.

## Review Focus

- Thai text without spaces must still match when the complete phrase occurs in the title; test this in the scorer task.
- A continuation must use the original opaque provider token and not receive a second query expansion; test this in the provider/query task.
- A cached response must not return a stale continuation after the existing continuation state has been consumed; test this in the cache integration task.
- Equal scores, duplicate markers, and missing channel/description metadata must preserve stable order and not throw; test this in the scorer task.
- A non-embeddable result must remain rejected at queue/play and skipped on advance; preserve and run the existing room/embed regression tests in the integration task.

## File Map

- Create `apps/api/src/modules/youtube/search-query.ts`: search mode, backward-compatible mode resolution, and one-shot Thai/Karaoke query expansion.
- Create `apps/api/src/modules/youtube/search-provider.ts`: provider interface and InnerTube adapter around the existing page fetchers.
- Create `apps/api/src/modules/youtube/search-ranking.ts`: pure score and stable rank functions over `VideoCompact` plus renderer metadata.
- Create `apps/api/src/modules/youtube/search-result-cache.ts`: bounded TTL cache for completed first-page API responses.
- Modify `packages/validators/src/youtube/http.ts`: accept optional `general`/`karaoke` search mode.
- Modify `apps/api/src/youtubei.ts`: use the provider boundary, query mode, ranking, cache, and continuation-safe cache lookup.
- Modify `apps/web/src/services/youtube-api.ts`: send the original query and explicit search mode.
- Modify `packages/personalization/src/rank-videos.ts`: boost an exact previously selected version using the already persisted `recentVideos` history.
- Test with focused API, validator, web-service/provider, and personalization tests; preserve existing embed/queue tests.

### Task 1: Add the shared search mode contract and Thai query builder

**Files:**
- Modify: `packages/validators/src/youtube/http.ts`
- Test: `packages/validators/tests/http.schema.test.ts`
- Create: `apps/api/src/modules/youtube/search-query.ts`
- Test: `apps/api/tests/modules/youtube/search-query.test.ts`

**Interfaces:**
- Produces `YoutubeSearchMode = 'general' | 'karaoke'` from the validator package.
- Produces `resolveYoutubeSearchMode(mode: YoutubeSearchMode | undefined, query: string): YoutubeSearchMode`.
- Produces `buildYoutubeSearchQuery(query: string, mode: YoutubeSearchMode): string`.

- [ ] **Step 1: Write failing validator tests**

  Add assertions that `{ query: 'เพลง', mode: 'karaoke' }` and `{ query: 'song', mode: 'general' }` pass, while an unknown mode fails and an omitted mode remains backward-compatible.

- [ ] **Step 2: Run validator tests to verify RED**

  Run `bunx vitest run --config vitest.config.mts packages/validators/tests/http.schema.test.ts`.
  Expected: the new mode cases fail because the schema has no mode field/enum yet.

- [ ] **Step 3: Implement the validator mode and query builder**

  Add the optional enum to `youtubeSearchBodySchema`. In `search-query.ts`, trim input, infer Karaoke mode only when the explicit mode is absent and an existing Karaoke marker is present, and append each missing marker from `karaoke` and `คาราโอเกะ` exactly once for an initial Karaoke query. General mode and empty input remain unchanged.

- [ ] **Step 4: Write failing query-builder tests**

  Cover Thai input, English input, an already-expanded query, general mode, empty input, and mode inference. Assert that expansion is idempotent and includes no extra `เนื้อร้อง`/`ดนตรีล้วน`/`ไม่มีเสียงร้อง` upstream terms.

- [ ] **Step 5: Run focused tests to verify RED for the new API**

  Run `bunx vitest run --config vitest.config.mts --project @vkara/api apps/api/tests/modules/youtube/search-query.test.ts`.
  Expected: the new import/function assertions fail before implementation.

- [ ] **Step 6: Run focused tests to verify GREEN**

  Run both focused commands again. Expected: validator and query tests pass with no warnings.

- [ ] **Step 7: Commit**

  ```bash
  git add packages/validators/src/youtube/http.ts packages/validators/tests/http.schema.test.ts apps/api/src/modules/youtube/search-query.ts apps/api/tests/modules/youtube/search-query.test.ts
  git commit -m "feat(search): add karaoke search mode and Thai query expansion"
  ```

### Task 2: Implement and test the pure Thai-aware ranking scorer

**Files:**
- Create: `apps/api/src/modules/youtube/search-ranking.ts`
- Test: `apps/api/tests/modules/youtube/search-ranking.test.ts`

**Interfaces:**
- Consumes `VideoCompact[]`, `YoutubeSearchMode`, and renderer metadata maps.
- Produces `scoreYoutubeSearchItem(item, context): { score: number; reasons: string[] }`.
- Produces `rankYoutubeSearchItems(items, context): VideoCompact[]` with stable provider-order ties.

- [ ] **Step 1: Write failing scorer tests**

  Build minimal `VideoCompact` fixtures and assert:
  - exact Thai title phrase plus `คาราโอเกะ` ranks above an unrelated title;
  - `instrumental`, `backing track`, `ดนตรีล้วน`, and `ไม่มีเสียงร้อง` are positive Karaoke signals;
  - matching artist/channel and renderer channel metadata help when compact channel data is absent;
  - live, Shorts, `#shorts`, and very short clips are penalized;
  - Official MV remains a valid lower-scored fallback;
  - view metadata/duration/verified metadata influence the score without becoming the primary title match;
  - missing descriptions/channels and equal scores do not throw and preserve input order;
  - the reasons identify karaoke markers but never claim that lyrics are verified.

- [ ] **Step 2: Run the scorer tests to verify RED**

  Run `bunx vitest run --config vitest.config.mts --project @vkara/api apps/api/tests/modules/youtube/search-ranking.test.ts`.
  Expected: import/function failures because the scorer does not exist.

- [ ] **Step 3: Implement the minimal pure scorer**

  Normalize Unicode with NFKC and case-folding; use full-phrase matching for contiguous Thai text plus token coverage for spaced Thai/Latin text. Apply explicit positive/negative constants, use compact fields first and renderer metadata as fallback, cap view-count influence, and sort only by descending score then original index. Keep the numeric value an internal fit score, not a probability exposed to users.

- [ ] **Step 4: Run the scorer tests to verify GREEN**

  Re-run the focused test. Expected: all ranking assertions pass.

- [ ] **Step 5: Commit**

  ```bash
  git add apps/api/src/modules/youtube/search-ranking.ts apps/api/tests/modules/youtube/search-ranking.test.ts
  git commit -m "feat(search): rank Thai karaoke candidates deterministically"
  ```

### Task 3: Add provider boundary and bounded first-page cache

**Files:**
- Create: `apps/api/src/modules/youtube/search-provider.ts`
- Create: `apps/api/src/modules/youtube/search-result-cache.ts`
- Test: `apps/api/tests/modules/youtube/search-result-cache.test.ts`
- Test: `apps/api/tests/modules/youtube/search-provider.test.ts`

**Interfaces:**
- `SearchProvider.searchInitial(query: string): Promise<SearchPageFetchResult>`.
- `SearchProvider.searchContinuation(continuation: string, existingResult?: SearchResult<'video'>): Promise<SearchPageFetchResult>`.
- `createInnertubeSearchProvider(client: Client): SearchProvider` delegates to the existing fetchers without changing their parsing behavior.
- `createSearchPageCache(options?): { get(key): SearchPageResponse | undefined; set(key, value): void; clear(): void; size(): number }`.
- `buildSearchPageCacheKey(query, mode): string` is normalized and mode-specific.

- [ ] **Step 1: Write failing provider/cache tests**

  Assert the cache returns a fresh value before TTL expiry, misses after expiry, evicts the oldest entry at its maximum, and keeps `general` and `karaoke` keys separate. Assert the provider factory exposes both methods and delegates with the same query/token by mocking only the existing page fetch module at the module boundary.

- [ ] **Step 2: Run focused tests to verify RED**

  Run `bunx vitest run --config vitest.config.mts --project @vkara/api apps/api/tests/modules/youtube/search-result-cache.test.ts apps/api/tests/modules/youtube/search-provider.test.ts`.
  Expected: missing-module or missing-method failures.

- [ ] **Step 3: Implement provider and cache**

  Keep the cache local, bounded, and short-lived (default 30 seconds / 100 entries). Remove expired entries on read and evict the oldest entry on overflow. Do not cache rejected requests. The provider adapter only delegates; the existing `postInnertube` remains the in-flight request deduplication layer.

- [ ] **Step 4: Run focused tests to verify GREEN**

  Re-run the cache/provider command. Expected: pass with no live YouTube calls.

- [ ] **Step 5: Commit**

  ```bash
  git add apps/api/src/modules/youtube/search-provider.ts apps/api/src/modules/youtube/search-result-cache.ts apps/api/tests/modules/youtube/search-provider.test.ts apps/api/tests/modules/youtube/search-result-cache.test.ts
  git commit -m "feat(search): add provider boundary and bounded result cache"
  ```

### Task 4: Wire smart search into the API and web request contract

**Files:**
- Modify: `apps/api/src/youtubei.ts`
- Modify: `apps/web/src/services/youtube-api.ts`
- Modify: `apps/web/src/lib/search-providers.ts` only if the response/mode type needs propagation
- Test: extend `apps/api/tests/modules/youtube/search-ranking.test.ts` or add a focused route-helper test for initial vs continuation ranking/cache behavior
- Test: add `apps/web/tests/services/youtube-api.test.ts` if the existing service test harness can assert request JSON

**Interfaces:**
- Initial API requests receive `{ query, mode }`; old clients omitting mode continue to work through mode inference.
- Continuation requests reuse the opaque token and the original query/mode; no second query expansion occurs.
- API response remains `{ items: YouTubeVideo[]; continuation: string | null }`.

- [ ] **Step 1: Write failing integration-contract tests**

  Pin that Karaoke web requests send the unexpanded original query plus `mode: 'karaoke'`, general requests send `mode: 'general'`, and an API first-page flow ranks raw items before `prepareYoutubeVideos`. Pin that a cached first page is used only while its continuation is still present in the existing search-instance state; otherwise the provider is called again. Preserve the existing response shape.

- [ ] **Step 2: Run the focused tests to verify RED**

  Run the relevant API/web test files. Expected: request-body and integration assertions fail against the current prefix-only web request and direct route fetches.

- [ ] **Step 3: Implement the smallest wiring change**

  In `youtubei.ts`, resolve mode, check the first-page cache, build one expanded initial query, call the provider adapter, rank each page's raw items before preparation, store continuation exactly as before, and cache only completed initial responses. On cache hit, require no continuation or an active continuation entry. In `youtube-api.ts`, send `query` unchanged and add the explicit mode; continuation calls use the same mode.

- [ ] **Step 4: Run focused tests to verify GREEN**

  Re-run the focused API/web tests and the existing embed/queue tests. Expected: all pass, including the old clients' omitted-mode schema case.

- [ ] **Step 5: Commit**

  ```bash
  git add apps/api/src/youtubei.ts apps/web/src/services/youtube-api.ts apps/web/src/lib/search-providers.ts apps/api/tests apps/web/tests/services
  git commit -m "feat(search): wire Thai karaoke ranking into YouTube search"
  ```

### Task 5: Use previously selected versions in local personalization

**Files:**
- Modify: `packages/personalization/src/rank-videos.ts`
- Test: `packages/personalization/tests/rank-videos.test.ts`

**Interfaces:**
- Existing `recordVideoEngagement` remains the source of selected-video history.
- Existing `rankVideos` gains a bounded exact-ID boost for `profile.recentVideos` and keeps stable order for non-selected ties.

- [ ] **Step 1: Write failing personalization test**

  Record a selected karaoke video, rank it against a same-query candidate with otherwise equal signals, and assert the selected video comes first; assert an unrelated recent video does not displace a strong title match.

- [ ] **Step 2: Run test to verify RED**

  Run `bunx vitest run --config vitest.config.mts packages/personalization/tests/rank-videos.test.ts`.
  Expected: the selected-version assertion fails because recent IDs are not scored.

- [ ] **Step 3: Implement the exact-ID score**

  Add one small score constant and check `profile.recentVideos` by ID inside the existing scorer. Keep the current channel/query/room scoring and stable tie-break intact; do not add a database or new persisted field.

- [ ] **Step 4: Run test to verify GREEN**

  Re-run the focused personalization suite. Expected: all existing and new tests pass.

- [ ] **Step 5: Commit**

  ```bash
  git add packages/personalization/src/rank-videos.ts packages/personalization/tests/rank-videos.test.ts
  git commit -m "feat(search): prefer previously selected karaoke versions"
  ```

### Task 6: Full verification and self-review

**Files:**
- Modify: documentation only if implementation details or limitations changed
- Test: full repository suite

- [ ] **Step 1: Run the complete required checks**

  Run, in order:

  ```bash
  bun run test
  bun run typecheck
  bun run lint
  bunx turbo run build --force
  ```

  Expected: all commands pass; production builds remain green for API, web, and TV verification.

- [ ] **Step 2: Review the diff against the spec**

  Confirm no media-processing path, quota bypass, public service mutation, new dependency, queue schema change, or false lyrics claim was introduced. Confirm continuation and embed safety paths are unchanged except for ordering/cache integration.

- [ ] **Step 3: Commit documentation/report updates if needed**

  Update the Phase 2 design/architecture notes with the actual cache TTL, scoring limits, and known limitations, then commit only if the review found documentation drift.
