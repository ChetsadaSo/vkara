# Thai Smart Karaoke Search Design

**Date:** 2026-10-24  
**Scope:** Phase 2 — deterministic Thai-aware YouTube search ranking

## Intent

Let a user enter a Thai song or artist name and see useful karaoke candidates near the top without downloading or transforming YouTube media. The feature must preserve vkara's existing YouTube iframe, room, queue, WebSocket, remote, and pagination contracts.

## Current state

- The API accepts `POST /search`, calls one InnerTube search page, maps compact rows to `YouTubeVideo`, and optionally applies the existing embed prefilter.
- `postInnertube` already coalesces identical in-flight requests, while continuation state is retained in the existing bounded search-instance cache.
- The web client currently prefixes `karaoke ` when the Karaoke toggle is on and applies a small local personalization rank.
- Queue insertion and playback already call `checkEmbeddable`; queue advance skips blocked videos safely.
- `VideoCompact` exposes title, description, channel, duration, live/Shorts flags, upload date, and view count. Renderer metadata adds verified/channel/view information for some result cards.
- Local personalization already records selected videos when users play or queue them, but the ranker does not yet give an exact previously-selected version an explicit boost.

## Goals

- Build one deterministic, Thai-aware query expansion for Karaoke mode.
- Rank candidates by exact/partial title and channel relevance, karaoke markers, metadata, duration, and negative live/Shorts/unrelated signals.
- Recognize Karaoke, Instrumental, Backing Track, lyrics/เนื้อร้อง, and Official MV markers without claiming that lyrics are actually present.
- Keep ranking stable for equal scores and preserve YouTube pagination.
- Add a small bounded first-page result cache and keep request deduplication within the existing provider/InnerTube boundary.
- Introduce a provider interface around the current InnerTube implementation so an official YouTube Data API adapter can be added later without changing the route contract.
- Keep embed validation before queue/play and the existing safe queue skip behavior.
- Use prior selected-video data in the local ranker so a previously chosen version can be preferred again for the same search.

## Non-goals

- No LLM, paid search API, YouTube Data API key, audio download, proxy, extraction, remixing, or stream transformation.
- No claim that a result has synchronized lyrics or that a karaoke score is factual; the score is an internal ranking signal.
- No room queue data-model change, PostgreSQL migration, account system, or Oracle/Cloudflare mutation.
- No change to TikTok search behavior or related-video ranking beyond preserving existing calls.

## Anti-goals

- Do not issue multiple search variants per keystroke to work around quota or rate limits.
- Do not bypass YouTube embed restrictions or treat an unverified result as authorized karaoke media.
- Do not hard-filter every non-karaoke result: Official MV remains a valid fallback, and the existing provider can still return useful results when markers are absent.
- Do not expose a probability label as if it were a verified fact.

## Approaches considered

### A. API-side rule-based ranking over compact provider rows — chosen

Rank raw `VideoCompact` rows before mapping and embed prefiltering. This keeps title, description, channel, `isShort`, live state, duration, view count, and renderer metadata available in one place. It gives every client the same base order and keeps the web personalization pass as a small local refinement. A bounded in-memory first-page cache reuses completed results, while `postInnertube` continues to deduplicate concurrent upstream calls.

### B. Browser-only ranking

Rank mapped `YouTubeVideo` rows in the web store. This is a smaller API diff, but description, Shorts state, raw metadata, and provider-specific signals are already gone. Ranking also becomes device-specific and repeats logic for every client.

### C. Switch to YouTube Data API now

Use the official API immediately and make it the only provider. This gives a formal contract, but requires a key/quota policy and an additional deployment secret before the rule-based behavior has been validated. It is a later adapter, not a Phase 2 prerequisite.

## Chosen design

### Query and provider boundary

The web sends the original trimmed query plus an explicit search mode (`general` or `karaoke`) to the API. The route asks a `SearchProvider` for the initial or continuation page. The first implementation is an InnerTube adapter over the existing `fetchSearchInitialPage` and `fetchSearchContinuationPage` functions; the route does not know the transport details.

In Karaoke mode, the adapter expands the initial query once with `karaoke` and `คาราโอเกะ` unless those markers are already present. Thai terms such as `เนื้อร้อง`, `ดนตรีล้วน`, and `ไม่มีเสียงร้อง` are ranking markers rather than four extra upstream requests. Continuations use the provider's opaque token and do not rebuild a different query.

### Ranking

The scorer returns an internal numeric score and a small reason set for tests/debugging. It uses normalized Unicode text and stable input order. Positive signals include exact query phrase in title, title token coverage, channel/description matches, karaoke/instrumental/backing/lyrics markers, useful non-live duration, verified/renderer metadata, and modest view-count evidence. Negative signals include live, Shorts, very short clip duration, and explicit unrelated/live/clip markers. Karaoke markers increase confidence that a row is a karaoke candidate; `lyrics`/`เนื้อร้อง` only indicate a title/description marker and never become a claim that lyrics are available.

The API ranks before `prepareYoutubeVideos`, so blocked embeds are removed without changing the relative order of playable candidates. The web's existing personalization rank remains after API results and gains an exact-video preference from its existing selected-video history.

### Cache and failure behavior

Completed first-page responses are cached in a bounded, short-TTL in-memory cache keyed by normalized query and mode. The cache is deliberately small and disposable; Redis remains the room/embeddability store. In-flight upstream requests continue to use the existing dedup helper. Cache failures or stale entries fall through to the provider; upstream failures preserve the existing `502 youtube_upstream_failed` response.

### Embed and queue safety

No new bypass is added. The existing list prefilter remains feature-flagged, `addVideoToRoom`/`playVideoNowInRoom` re-check embeddability before mutation, and `nextVideoInRoom` skips blocked queue heads. Regression tests will pin these boundaries while the search changes remain isolated.

## Constraints

- Use existing Bun/Turborepo/TypeScript/Vitest conventions and no new dependency.
- Preserve English, Vietnamese, and Thai UI behavior.
- Preserve MIT attribution and the embedded-player legal boundary.
- Run the full test, typecheck, lint, and production build checks before declaring the phase complete.
- Do not touch credentials, Oracle resources, billing, public ports, firewall rules, or production data.

## Acceptance checks

- Thai karaoke query expansion is deterministic, idempotent, and only applied to the initial Karaoke search.
- Candidate ordering places a title/artist-matching karaoke or instrumental row above an unrelated, live, Shorts, or official-MV-only row when signals support that decision.
- Equal-score rows preserve provider order.
- A cached first-page request does not issue a second upstream search and still returns its continuation while the existing continuation state is valid.
- Selected video history boosts the exact previously selected version without breaking stable ordering for other results.
- Existing embed and queue tests remain green.
