# Thai Karaoke Party — Oracle Production Handoff

สถานะ: deployed and externally reachable

## Production endpoint

- Website: https://karaoke.surerod.com/th
- QR/share link format: `https://karaoke.surerod.com?roomId=<4-digit-room-id>`
- API health: `https://karaoke.surerod.com/api/vkara/health`
- WebSocket endpoint: `wss://karaoke.surerod.com/ws`

## Deployed release

- Git branch: `codex/release-oracle`
- Deployed runtime source/image tag: `3b1101d`
- Image: `lehuygiang28/vkara-aio:kararod-3b1101d` (Linux ARM64)
- Previous rollback image retained: `lehuygiang28/vkara-aio:kararod-d607396`
- Phase 4 guest persistence: enabled against the private PostgreSQL service
  `vkara-user-data-db`; the database has no host-published port.
- Singing-score/API and experiment flags: disabled; no reference catalog is mounted
- AI/Whisper worker: not started
- Starter catalog now contains Thai singer-first music playlists only; the retired
  Vietnamese starter playlists and karaoke-only starter catalog are no longer shipped.
- TV playback controls now include a browser/TV fullscreen toggle beside settings.
- First-use guide: enabled in the TV and phone room lobbies; it opens once per browser and remains available from `วิธีใช้งาน` / `How it works`.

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
vkara-aio              lehuygiang28/vkara-aio:kararod-3b1101d    healthy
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

Physical phone-camera QR scanning and waiting for a full YouTube video to reach
its natural end were not performed by the automation environment. The QR share
URL and the remote-room flow were verified directly. The dedicated `/th/tv`
route is full-screen; the combined `/th` layout keeps search/queue on the
right, while TV playback exposes its queue shelf through the TV controls.

## Operations

Run on the VM:

```bash
cd /home/opc/vkara-release-3b1101d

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

The previous image retained for this release is `kararod-d607396`. To roll back
only the AIO application while keeping the private guest-data volume:

```bash
cd /home/opc/vkara-release-d607396
sudo -n env COMPOSE_TAG=kararod-d607396 NEXT_PUBLIC_APP_URL=https://karaoke.surerod.com PUBLIC_APP_URL=https://karaoke.surerod.com \
  docker compose --profile aio --profile user-data \
  -f docker-compose.yml -f docker-compose.oracle.yml -f docker-compose.user-data.yml \
  up -d --no-build vkara_aio
```

Do not run `docker system prune`, remove unrelated volumes, or expose the internal Redis/PostgreSQL services.

## Known limitations

- This VM is shared with existing services; available disk and memory should be monitored.
- Redis reports the host-level `vm.overcommit_memory` warning. It is non-fatal in the current run and was not changed globally because the VM is shared.
- AI/Whisper/TikTok-specific experimental paths are disabled in this first production release.
- A restart can produce brief Cloudflare 502 entries while the AIO health check is
  still `starting`; in the final test the container became healthy and public
  HTTPS/WSS recovered within seconds.
- Cloudflare/Next static assets are long-lived cached assets. Deployments should use a new image tag and be tested in a fresh browser; stale browser caches may require a hard refresh.
