# Thai Karaoke Party — Phase 4 guest data operations

สถานะ: implementation complete in `codex/release-oracle`; not enabled in Oracle Production

Phase 4 is deliberately additive. Redis remains the source of truth for live
rooms, queues, participants, and playback. PostgreSQL is an optional private
boundary for anonymous guest favorites, bounded history, search history, and
party playlists. The current Oracle release/tag and Cloudflare Tunnel are not
changed by these instructions.

## Enable only in a disposable or explicitly approved environment

The database service has no host port and is attached only to the existing
Compose network:

```bash
export VKARA_POSTGRES_PASSWORD='use-a-secret-from-your-secret-store'
docker compose \
  -f docker-compose.yml \
  -f docker-compose.user-data.yml \
  --profile user-data up -d vkara_user_data_db
```

Set the API environment privately (never commit it or print it in logs):

```dotenv
VKARA_PERSISTENT_USER_DATA=true
DATABASE_URL=postgres://vkara:<password>@vkara-user-data-db:5432/vkara
VKARA_DATABASE_POOL_MAX=10
```

Apply the forward-only migration before restarting the API:

```bash
DATABASE_URL='postgres://vkara:<password>@127.0.0.1:5432/vkara' \
  bun scripts/db-migrate.ts
```

The runner records a SHA-256 checksum for each applied migration and refuses
to continue if an already-applied migration is edited. Existing rows from the
first checkpoint are backfilled with their checksum without changing data.

When the API runs in the same Compose network, use the private service hostname
instead of `127.0.0.1`. If the API cannot connect or a migration fails, the API
continues to serve live karaoke and reports the persistence check as `down`;
durable-data requests fail closed rather than blocking room playback.

## Health and logs

`GET /health` reports:

- `checks.redis`: live-room Redis readiness (`up` or `down`)
- `checks.userData`: `disabled`, `up`, or `down`
- top-level `status`: `ok` unless Redis or an enabled database is unavailable

Existing service commands remain scoped to the karaoke stack:

```bash
docker compose --profile api -f docker-compose.yml ps
docker logs --tail=200 vkara-api
docker logs --tail=200 vkara-user-data-db
```

Do not run `docker system prune`, remove unrelated volumes, or publish the
PostgreSQL/Redis ports through Cloudflare.

## Backup and restore

The backup script uses PostgreSQL custom format and a restrictive file mode:

```bash
DATABASE_URL='postgres://vkara:<password>@vkara-user-data-db:5432/vkara' \
  scripts/db-backup.sh backups/vkara-user-data-$(date -u +%Y%m%dT%H%M%SZ).dump
```

Restore into a new or explicitly selected target. The script does not use
`--clean` and will not drop an existing database:

```bash
DATABASE_URL='postgres://vkara:<password>@new-user-data-db:5432/vkara_restore' \
  scripts/db-restore.sh backups/vkara-user-data-20261025T000000Z.dump
```

After restore, run the migration command against the target and verify
`checks.userData: up` before considering it a recovery candidate.

## Restart and rollback

Restart only the services in the approved Compose project:

```bash
docker compose --profile api -f docker-compose.yml restart vkara_api
docker compose --profile user-data -f docker-compose.yml -f docker-compose.user-data.yml restart vkara_user_data_db
```

To roll back the application without deleting guest data, set
`VKARA_PERSISTENT_USER_DATA=false` (or restore the prior application image) and
restart the API/web services. The PostgreSQL volume and additive schema remain
untouched. Re-enable only after the restored application has been verified with
the same migration and health checks.

## Current limits

- Guest data follows the `vkara_identity` cookie; clearing cookies creates a new
  anonymous identity.
- Share links can be created as view-only or edit-capable. Edit permission is
  enforced in the API/repository boundary, and revoke invalidates active links.
- WebSocket guest identity is resolved from the existing guest cookie during
  upgrade; queue items carry a short-lived attribution marker and play-history
  inserts are idempotent by room/queue item. A missing cookie still leaves the
  live room fully usable, but cannot produce durable attribution.
- Playlist metadata has a refresh timestamp and share permissions are additive
  migration fields. A provider-aware metadata refresh worker is still deferred.
- No PostgreSQL integration test was run unless a disposable PostgreSQL service
  is explicitly started; unit tests cover the migration contract, disabled path,
  cookie/hash policy, and route behavior.
- External mobile-camera QR testing and Oracle/Cloudflare deployment are outside
  this Phase 4 implementation run. Production remains untouched.
