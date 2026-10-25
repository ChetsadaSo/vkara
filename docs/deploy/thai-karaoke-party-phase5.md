# Thai Karaoke Party — Phase 5 local vocal separation

สถานะ: implemented as an opt-in MVP; disabled by default and not enabled in
Oracle Production.

Phase 5 processes only a local MP3, WAV, or FLAC file after the user confirms
they own it or have permission to process it. It never downloads, extracts, or
transforms YouTube/TikTok media, and it does not change the existing iframe
player or room queue.

## Enable in a private test environment

Set the API flag and the matching build-time web flag only after the worker
runtime and private shared volume are ready:

```dotenv
VKARA_VOCAL_SEPARATION=true
NEXT_PUBLIC_VKARA_VOCAL_SEPARATION=true
VKARA_VOCAL_STORAGE_DIR=/data/vkara-vocal
VKARA_VOCAL_MAX_UPLOAD_BYTES=104857600
VKARA_VOCAL_JOB_TTL_SECONDS=86400
VKARA_VOCAL_MAX_ACTIVE_JOBS=2
VKARA_VOCAL_MAX_STORAGE_BYTES=524288000
```

The browser flag is baked into the Next.js image. Rebuild the web/AIO image
after changing it; changing only the runtime API environment does not reveal
the panel in an already-built web image.

The worker is an opt-in Compose profile and has no host port:

```bash
docker compose --profile vocal-worker build vkara_vocal_worker
docker compose --profile vocal-worker up -d vkara_vocal_worker
```

Set `VOCAL_REDIS_HOST` to the private Redis hostname used by the API when the
default `api_redis` service name is not correct. The worker and API must mount
the same private `vkara_vocal_data` volume.

## Runtime contract

- `POST /vocal-separation/jobs` accepts `multipart/form-data` with `file` and
  `rightsConfirmed=true`.
- The response includes a random job token once. The token is stored only as a
  SHA-256 hash and must be sent as `X-VKARA-Job-Token` or a Bearer token for
  status/output requests.
- Status is `queued`, `processing`, `completed`, `failed`, or `cancelled`.
- Completed jobs expose only the fixed `vocals` and `accompaniment` tracks.
- Job state uses Redis TTL; input/output files are private and are removed by
  the API cleanup path after expiry. Do not expose the storage volume or Redis
  to the public network.

## Rollback and limits

Set both feature flags to `false` and restart/rebuild only the approved API/web
services. Existing karaoke rooms, YouTube search, PostgreSQL guest data, and
Redis room state are independent of this feature. The worker may be stopped
without affecting normal rooms.

The worker uses Demucs v4 in an isolated Python image. The upstream project is
not actively maintained, so keep the worker optional and pin/review the image
before production use. CPU-only separation can be slow and memory-heavy; an
ARM host may require a separate compatible worker host. No worker image build,
Oracle worker deployment, mobile upload test, or external audio-quality test
was run. The API route/config contracts and worker Python syntax passed the
release gate; the worker remains off in Production.
