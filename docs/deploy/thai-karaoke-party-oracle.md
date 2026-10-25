# Thai Karaoke Party — Oracle Production Handoff

สถานะ: deployed and externally reachable

## Production endpoint

- Website: https://karaoke.surerod.com/th
- QR/share link format: `https://karaoke.surerod.com?roomId=<4-digit-room-id>`
- API health: `https://karaoke.surerod.com/api/vkara/health`
- WebSocket endpoint: `wss://karaoke.surerod.com/ws`

## Deployed release

- Git branch: `codex/release-oracle`
- Deployed runtime source/image tag: `d607396`
- Image: `lehuygiang28/vkara-aio:kararod-d607396` (Linux ARM64)
- Singing-score/API and experiment flags: disabled; no reference catalog is mounted
- AI/Whisper worker: not started
- First-use guide: enabled in the TV and phone room lobbies; it opens once per browser and remains available from `วิธีใช้งาน` / `How it works`.

The release includes the production browser environment mirror for the disabled experiments flag. This prevents the client bundle from reading the server-only flag at runtime.

## Oracle topology

- VM: existing `surerod-audio-relay`
- Architecture: Oracle Linux 9 AArch64, `VM.Standard.A1.Flex`, 2 OCPU / 12 GB RAM
- AIO origin: `127.0.0.1:3100 -> container:3000`
- Cloudflare Tunnel: routes `karaoke.surerod.com` to the private Docker network
- Public Redis/PostgreSQL/Admin ports: not exposed
- Redis persistence: Docker volume `vkara-karaoke_vkara_aio_data`, AOF enabled
- PostgreSQL: not required by the currently enabled room/queue flow

Only the Karaoke AIO and its dedicated Cloudflare Tunnel containers were started/recreated. Existing host services were not stopped or removed.

## Current containers

```text
vkara-aio              lehuygiang28/vkara-aio:kararod-d607396    healthy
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

Physical phone-camera QR scanning and waiting for a full YouTube video to reach its natural end were not performed by the automation environment. The QR share URL and the remote-room flow were verified directly.

## Operations

Run on the VM:

```bash
cd /home/opc/vkara-release-d607396

# Status
sudo -n env COMPOSE_TAG=kararod-d607396 NEXT_PUBLIC_APP_URL=https://karaoke.surerod.com PUBLIC_APP_URL=https://karaoke.surerod.com \
  docker compose --profile aio -f docker-compose.yml -f docker-compose.oracle.yml ps

# Logs
sudo docker logs --tail=200 vkara-aio
sudo docker logs --tail=200 vkara-karaoke-tunnel

# Restart only Karaoke AIO
sudo -n docker compose --profile aio -f docker-compose.yml -f docker-compose.oracle.yml restart vkara_aio
```

## Rollback

The known-good image running immediately before this release was
`kararod-7a28188`. To
roll back only the Karaoke stack:

```bash
cd /home/opc/vkara-release-7a28188
sudo -n env COMPOSE_TAG=kararod-7a28188 NEXT_PUBLIC_APP_URL=https://karaoke.surerod.com PUBLIC_APP_URL=https://karaoke.surerod.com \
  docker compose --profile aio -f docker-compose.yml -f docker-compose.oracle.yml up -d --no-build vkara_aio vkara_tunnel
```

Do not run `docker system prune`, remove unrelated volumes, or expose the internal Redis/PostgreSQL services.

## Known limitations

- This VM is shared with existing services; available disk and memory should be monitored.
- Redis reports the host-level `vm.overcommit_memory` warning. It is non-fatal in the current run and was not changed globally because the VM is shared.
- AI/Whisper/TikTok-specific experimental paths are disabled in this first production release.
- Cloudflare/Next static assets are long-lived cached assets. Deployments should use a new image tag and be tested in a fresh browser; stale browser caches may require a hard refresh.
