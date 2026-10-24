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
6. **Oracle deployment:** keep PostgreSQL/Redis private, expose only the web edge through Cloudflare Tunnel, and separate any CPU-heavy worker.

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

## Operational guardrails

- Never commit real `.env` files or credentials.
- Do not expose Redis, PostgreSQL, or admin interfaces publicly.
- Do not alter existing Oracle/Cloudflare services until the actual VM, network, and running containers are inspected and the owner explicitly authorizes changes.
- Keep upstream attribution and YouTube legal disclaimers in the Thai documentation.

