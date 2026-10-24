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

## Operational guardrails

- Never commit real `.env` files or credentials.
- Do not expose Redis, PostgreSQL, or admin interfaces publicly.
- Do not alter existing Oracle/Cloudflare services until the actual VM, network, and running containers are inspected and the owner explicitly authorizes changes.
- Keep upstream attribution and YouTube legal disclaimers in the Thai documentation.

