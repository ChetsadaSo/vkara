# Thai Karaoke Party — Oracle Production Handoff

สถานะ: deployed and externally reachable; browser-local singing score fallback and opt-in WebRTC car audio enabled

## Production endpoint

- Website: https://karaoke.surerod.com/th
- QR/share link format: `https://karaoke.surerod.com?roomId=<4-digit-room-id>`
- API health: `https://karaoke.surerod.com/api/vkara/health`
- WebSocket endpoint: `wss://karaoke.surerod.com/ws`

## Deployed release

- Git branch: `codex/release-oracle`
- Deployed runtime source/image tag: `9220e8d`
- Image: `lehuygiang28/vkara-aio:kararod-9220e8d` (Linux ARM64)
- Previous rollback image retained: `lehuygiang28/vkara-aio:kararod-adc7612`
- Phase 4 guest persistence: enabled against the private PostgreSQL service
  `vkara-user-data-db`; the database has no host-published port.
- Browser singing-score flag: enabled at build time (`NEXT_PUBLIC_VKARA_SINGING_SCORE=true`)
- Singing-score API/catalog flag: disabled (`VKARA_SINGING_SCORE=false`); no reference catalog is mounted,
  so the public route intentionally returns 404 and the browser uses the basic fallback score
- Vocal separation/AI/Whisper worker: disabled/not started
- Starter catalog now contains Thai singer-first music playlists only; the retired
  Vietnamese starter playlists and karaoke-only starter catalog are no longer shipped.
- TV playback controls now include a browser/TV fullscreen toggle beside settings.
- The player overlay now has explicit `ปิดคิว` / `Close queue` and
  `เต็มจอ` / `Fullscreen` controls for touch devices.
- Fullscreen now targets only the player surface, so the right-side playlist is
  excluded; opening the queue/settings exits fullscreen first and then opens the panel.
- Player QR visibility follows the room's `แสดง QR ในหน้าจอทีวี` setting in both
  player and combined layouts.
- Narrow player surfaces use icon-only queue/fullscreen controls to prevent the
  right-corner controls from colliding with each other or the QR marker.
- Exiting fullscreen now selects and opens the playlist panel automatically;
  the duplicate empty-state `เปิดคิว` shortcut is also removed; empty state keeps
  only the primary `ค้นหาวิดีโอ` action.
- TV/QR lobby copy now uses theme-aware foreground colors so it remains readable
  on both light and dark browser surfaces.
- First-use guide: enabled in the TV and phone room lobbies; it opens once per browser and remains available from `วิธีใช้งาน` / `How it works`.
- Car mode uses a same-origin bridge to the private SureRod Music API and a public WebRTC/WHEP audio stream with Media Session controls. The TV remains QR-only while car mode is enabled.
- Car audio does not poll, queue, or prewarm the shared stream until the user explicitly presses the audio button on the phone. This prevents merely opening a room from mutating playback for other devices.
- Car mode now publishes the room invite QR as Media Session artwork on the phone browser, so a supported car media surface can show the room QR while Brave continues the audio session with the phone screen off.

The release includes the production browser environment mirror for the disabled experiments flag. This prevents the client bundle from reading the server-only flag at runtime.

## Oracle topology

- VM: existing `surerod-audio-relay`
- Architecture: Oracle Linux 9 AArch64, `VM.Standard.A1.Flex`, 2 OCPU / 12 GB RAM
- AIO origin: `127.0.0.1:3100 -> container:3000`
- Cloudflare Tunnel: routes `karaoke.surerod.com` to the private Docker network
- Public Redis/PostgreSQL/Admin ports: not exposed
- Redis persistence: Docker volume `vkara-karaoke_vkara_aio_data`, AOF enabled
- PostgreSQL: private `postgres:16-alpine` service for optional guest data;
  Redis remains the source of truth for live rooms and playback.

Only the Karaoke AIO, its private user-data database, and its dedicated
Cloudflare Tunnel containers were started/recreated. Existing host services
and unrelated containers were not stopped or removed.

## Current containers

```text
vkara-aio              lehuygiang28/vkara-aio:kararod-9220e8d    healthy
vkara-user-data-db     postgres:16-alpine                        healthy
vkara-karaoke-tunnel   cloudflare/cloudflared:2026.6.1   running
```

## Verification performed

- HTTPS page returned HTTP 200 through Cloudflare.
- API health returned `status: ok` and `redis: up`.
- External WSS handshake returned `101 Switching Protocols` and a WebSocket pong.
- TV lobby created a room and rendered its QR code and room code.
- The URL represented by the QR was opened in a separate browser and joined the same room.
- Thai YouTube search returned real results.
- A YouTube karaoke embed played on the main screen.
- A song was added from the main screen and two additional devices were shown online in room settings.
- A song was added from the remote/mobile flow and the main-screen queue updated from 1 to 2.
- Manual next-song transition moved the player to the next queued item and reduced the queue.
- Refresh completed without application console errors in a fresh Brave production tab.
- AIO restart completed successfully; Redis reloaded its AOF and the room/current song/queue survived. Public HTTPS, API health and WSS recovered afterwards.
- Fresh external smoke test on the deployed image created a room, joined a second
  participant, searched YouTube in general/sung-result mode, checked embeddability,
  added two videos from the remote client, and advanced with `videoFinished`.
- The deployed AIO container was restarted after that smoke test and returned to
  `healthy`; the public page, API health, and WSS handshake recovered.
- The deployed build includes the first-use guide for TV/big-screen setup,
  phone/remote setup, joining the same room, queueing songs, and switching
  layout modes.
- Phase 4 private PostgreSQL migration was applied twice on an Oracle ARM64
  disposable target; favorites, history, search history, playlists, share
  permissions/revocation, backup, restore, and row-count checks passed.
- Production `GET /api/vkara/user-data` reported `enabled: true`; a temporary
  favorite, playlist, item, and view-only share were created and cleaned up.
- A production PostgreSQL custom-format backup was created at
  `/home/opc/backups/vkara-user-data-20261025T134808Z.dump` with mode `600`.
- After the final image deploy, `vkara-aio` was restarted and returned to
  `healthy`; public HTTPS, API health, and WSS recovered.
- Follow-up release `3b1101d` was built for Linux ARM64 and deployed by recreating
  only `vkara-aio`; the existing PostgreSQL, Redis data volume, and Cloudflare
  Tunnel containers were left in place. Public HTTPS/API/WSS checks passed after
  the switch, and the fresh TV page showed Thai singer-first playback plus the
  fullscreen control.
- Release `572ac56` passed the full local gate (`bun run ci`: 157 test files / 837
  tests, API and web typecheck, lint, production build, and TV verification), was
  built as an ARM64 image, and was deployed by recreating only `vkara-aio`.
- Release `100cc99` passed the full local gate (`bun run ci`: 158 test files / 838
  tests, API and web typecheck, lint, production build, and TV verification), was
  built as an ARM64 image, and was deployed by recreating only `vkara-aio`.
- Fresh production QA after `100cc99` found no `เปิดคิว` button in the empty
  remote state (one `ค้นหาวิดีโอ` action remains), no browser console errors or
  warnings, and fullscreen controls had separate hit areas with no overlap at the
  tested desktop size. Exiting fullscreen reopened the queue panel as designed.
- After the switch, the public site returned HTTP 200, API health reported
  `status: ok` with Redis and PostgreSQL guest data up, and an external WSS client
  received `pong`.
- A fresh HTTPS browser joined room `4760`, rendered the current YouTube video,
  opened mobile Settings, and showed `ใช้คะแนนพื้นฐานได้ทันที`; while playback was
  running the `เริ่มให้คะแนน` control became enabled. Browser console error logs
  were empty. Microphone permission and an actual singing session were not granted
  or run by automation, so that final device-permission step remains manual QA.
- The deployed public reference lookup returned HTTP 404 as intended because the
  rights-confirmed catalog/API flag remains disabled. This is what activates the
  no-AI browser-local performance fallback.
- The score hardening in this release ignores out-of-range microphone samples,
  measures merged voiced windows rather than one elapsed span, and pins the
  server-side experimental score/separation flags off in the Oracle overlay.
- To make build space on the shared VM, only three unreferenced obsolete vkara AIO
  image tags (`kararod-3f50d7c`, `kararod-7a28188`, `fb77ac7`) were removed. No
  containers, volumes, Redis data, PostgreSQL data, unrelated images, or Docker
  system-wide prune were used.
- During the `9220e8d` build, two additional unreferenced old vkara AIO tags
  (`kararod-0bdd7fe`, `kararod-e6dab8d`) and the failed partial build tag were
  removed to recover disk space. The prior rollback image `kararod-adc7612`
  remains available; no containers, volumes, Redis data, PostgreSQL data,
  unrelated images, or Docker system-wide prune were used.
- Release `99b8092` passed the fresh local gate (`bun run ci`: 171 test files /
  889 tests, API/web typecheck, lint, production build) and was built on the
  Oracle AArch64 VM. Only `vkara-aio` was recreated; Redis data, the private
  PostgreSQL service, and the Cloudflare Tunnel were left in place.
- Post-deploy external smoke returned HTTP 200 for `/th`, `/th/tv`, API health,
  and both music-bridge read endpoints. Health reported `redis: up` and
  `userData: up`; a WSS client received `pong`, created a temporary room, and
  closed it successfully.
- The bridge reported HLS transport and the public HLS proxy returned HTTP 200
  while idle. The browser does not use the private agent HLS URL directly.
- Release `67c5112` passed the fresh local gate (`bun run ci`: 171 test files /
  890 tests, API/web typecheck, lint, production build) and was built as an
  ARM64 image. Only `vkara-aio` was recreated; PostgreSQL and the Cloudflare
  Tunnel remained in place.
- Release `adc7612` passed the web gate (277 tests, lint, and production build),
  was built as an ARM64 image, and only `vkara-aio` was recreated. PostgreSQL,
  Redis data, and the Cloudflare Tunnel were left in place. Post-deploy HTTPS,
  API health, WSS `pong`, and the WebRTC transport advertisement passed.
- Fresh Brave QA joined a temporary room with a real YouTube search result,
  enabled car mode, verified the TV rendered the QR-only car screen, and
  verified the phone's Media Session artwork was a `data:image/png` room QR.
  No console errors or failed requests were observed; the music bridge was
  mocked for this browser assertion so the shared SureRod Music queue stayed
  empty.
- Release `9220e8d` passed the full local gate (`bun run ci`: 173 test files /
  913 tests, API/web typecheck, lint, production build, and TV verification),
  was built successfully for Oracle ARM64, and only `vkara-aio` was recreated.
  Redis/PostgreSQL/Tunnel containers and their volumes were left in place.
- The embed-filter fix is live: only confirmed YouTube embed blocks are
  excluded; incomplete/upstream-unknown responses remain eligible and are not
  cached as `0`. The new `youtube-embed:v2:{videoId}` namespace avoids stale
  false negatives from the old parser. Public search still returned long videos
  (including 40-minute results), and `/check-embeddable` returned `true` for
  two public sample videos.
- Post-deploy smoke after `9220e8d` returned HTTP 200 for `/th` and `/th/tv`,
  API health `status: ok` with Redis up, and an external WSS client received
  `pong`. The AIO container reported `healthy`.

Physical phone-camera QR scanning and waiting for a full YouTube video to reach
its natural end were not performed by the automation environment. The QR share
URL and the remote-room flow were verified directly. The dedicated `/th/tv`
route is full-screen; the combined `/th` layout keeps search/queue on the
right, while TV playback exposes its queue shelf through the TV controls.

## Operations

Run on the VM:

```bash
cd /home/opc/vkara-release-9220e8d

# Status
sudo -n docker compose --profile aio --profile user-data \
  -f docker-compose.yml -f docker-compose.oracle.yml -f docker-compose.user-data.yml ps

# Logs
sudo docker logs --tail=200 vkara-aio
sudo docker logs --tail=200 vkara-user-data-db
sudo docker logs --tail=200 vkara-karaoke-tunnel

# Restart only Karaoke AIO
sudo -n docker compose --profile aio --profile user-data \
  -f docker-compose.yml -f docker-compose.oracle.yml -f docker-compose.user-data.yml restart vkara_aio
```

## Rollback

The previous image retained for this release is `kararod-adc7612`. To roll back
only the AIO application while keeping the private guest-data volume:

```bash
cd /home/opc/vkara-release-9220e8d
sudo -n env COMPOSE_PROJECT_NAME=vkara-karaoke COMPOSE_TAG=kararod-adc7612 NEXT_PUBLIC_APP_URL=https://karaoke.surerod.com PUBLIC_APP_URL=https://karaoke.surerod.com NEXT_PUBLIC_VKARA_SINGING_SCORE=true \
  docker compose --profile aio --profile user-data \
  -f docker-compose.yml -f docker-compose.oracle.yml -f docker-compose.user-data.yml \
  up -d --no-build --no-deps vkara_aio
```

Do not run `docker system prune`, remove unrelated volumes, or expose the internal Redis/PostgreSQL services.

## Known limitations

- This VM is shared with existing services; available disk and memory should be monitored.
- Redis reports the host-level `vm.overcommit_memory` warning. It is non-fatal in the current run and was not changed globally because the VM is shared.
- AI/Whisper/TikTok-specific experimental paths are disabled in this first production release.
- The basic singing score is intentionally not melody-accurate: it measures local
  pitch stability and coverage until an approved reference catalog is available.
  Exact reference scoring remains implemented but unavailable for ordinary songs.
- Remote singing audio/WebRTC routing is not deployed. The microphone remains on
  the singer's device and no audio is sent to the room.
- Android Auto DHU transport connected from the paired Galaxy A52s, but the DHU
  session did not obtain video focus and the web app is not a native Android
  Auto media package. Native Android Auto launcher/control compatibility and
  guaranteed screen-off playback are therefore not claimed; the car-mode
  browser/WebRTC bridge is verified at the HTTPS, WSS, and public transport
  levels until a real phone/vehicle screen-off test is completed.
- Global song popularity aggregation and recommendation UI are not deployed yet;
  the current starter playlists are Thai singer-first curated lists.
- A restart can produce brief Cloudflare 502 entries while the AIO health check is
  still `starting`; in the final test the container became healthy and public
  HTTPS/WSS recovered within seconds.
- Cloudflare/Next static assets are long-lived cached assets. Deployments should use a new image tag and be tested in a fresh browser; stale browser caches may require a hard refresh.
