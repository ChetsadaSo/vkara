# Thai Karaoke Party — Phase 6 singing score operations

สถานะ: implemented on `codex/release-oracle`; ยังไม่ deploy Production ในรอบนี้ และ exact reference catalog/API remains disabled

Phase 6 is an opt-in browser-local singing score owned by the TV/player page.
The TV device captures microphone samples only after the singer presses Start,
estimates pitch with Web
Audio, and compares the result with a private reference melody for the exact
YouTube `videoId` currently playing in the room.

The feature does not download, proxy, extract, or transform YouTube media. It
does not upload, record, or persist microphone audio. The room, queue, YouTube
iframe, Redis state, and WebSocket playback commands are independent of the
score. If the feature is disabled or a reference is unavailable, karaoke keeps
working normally.

## Enablement checklist

Enable the API and web flags together, only in an explicitly approved
environment:

```dotenv
# API runtime
VKARA_SINGING_SCORE=true
VKARA_SINGING_REFERENCE_CATALOG_PATH=/private/vkara/melodies.json

# Optional safety bounds; these are already the defaults.
VKARA_SINGING_MAX_REFERENCE_NOTES=2000
VKARA_SINGING_MAX_REFERENCE_DURATION_MS=900000

# Web build-time flag; rebuild the web image after changing it.
NEXT_PUBLIC_VKARA_SINGING_SCORE=true
```

Keep the catalog outside the repository and outside any public/static directory.
For a split deployment, mount it read-only into the API container or VM, for
example:

```yaml
services:
  vkara_api:
    volumes:
      - /private/vkara/melodies.json:/private/vkara/melodies.json:ro
```

For AIO, use the equivalent read-only mount on the approved Compose service. Do
not put the catalog under `apps/web/public`, expose it through Caddy, or print
its contents/path in logs. The API loader reads it once per process and returns
an empty catalog on missing, malformed, duplicate, oversized, or otherwise
invalid input.

## Catalog format

The catalog is JSON with a `references` array. Every entry must have
`version: 1`, a safe `id`, a YouTube `videoId`, a positive `durationMs`, a
rights-confirmation marker, and one or more bounded notes. Notes use half-open
time windows (`startMs <= t < endMs`) and MIDI note numbers:

```json
{
  "references": [
    {
      "version": 1,
      "id": "song-example-v1",
      "videoId": "dQw4w9WgXcQ",
      "durationMs": 184000,
      "source": "rights-confirmed-manual",
      "rightsConfirmed": true,
      "notes": [
        { "startMs": 0, "endMs": 600, "midi": 60 },
        { "startMs": 600, "endMs": 1200, "midi": 62 }
      ]
    }
  ]
}
```

The example video ID is only a schema placeholder; it is not a bundled
reference and does not grant rights. A catalog entry is accepted only when the
operator has confirmed the rights and the melody data validates. The default
limits are 2,000 notes per reference and 15 minutes per reference. Keep the
catalog bounded and review it before mounting it in production.

The API lookup is:

```text
GET /singing-score/reference/:videoId
```

An exact match returns `enabled: true`, `supported: true`, and the reference.
A valid but unlisted video returns `enabled: true`, `supported: false`. With the
API flag off, the route is not mounted and returns the normal 404 behavior.

## User flow and calibration

1. Open the room on the TV/player and join the same room from the singer's phone.
2. On the TV/player, open Settings and wait for the currently playing video to resolve.
3. If no exact reference exists, the TV panel offers a clearly labeled Basic
   performance score. It measures vocal stability and coverage, not melody
   accuracy; playback is unaffected.
4. If an exact reference is supported, set the local latency correction between 0 and 500 ms, then
   press Start on the TV and accept the TV browser microphone prompt.
5. Press Stop/finish to show overall, pitch, timing, and matched-note scores.

The phone remains a remote/controller. It does not capture the singer's
microphone and the old remote-device score panel is intentionally not mounted.
The API issues a short-lived capability to the TV WebSocket session after the
room join; score messages must carry that capability and the server-side
participant role. A browser cannot cryptographically prove that it is a
physical television, so this is a session/role boundary rather than hardware
attestation. A new device joining an existing room is treated as a remote;
the TV score session is the room creator or a previously assigned TV
participant.

The latency value is local to that browser tab. It is subtracted from the local
sample timeline before scoring and is not stored in Redis, sent through
WebSocket, or shared with the room. Start is blocked while the room is paused
or has no current video. Track changes and pause/stop automatically release the
capture session.

## Privacy and cleanup

- The implementation uses `getUserMedia`, `AudioContext`, and `AnalyserNode`.
- It does not use `MediaRecorder`, upload endpoints, audio files, or durable
  microphone storage.
- Captured pitch samples are bounded in memory and discarded when the session
  stops, the track changes, playback pauses, the component unmounts, or an
  error occurs.
- Browser microphone permissions are controlled by the user/browser on the TV.
  A denied
  permission is surfaced in the panel and does not affect room playback.
- Reference melodies are operator-provided metadata and should be treated as
  private operational data. Do not put unapproved lyrics, recordings, or
  copyrighted source material in the catalog.

## Health, logs, and verification

The singing-score route does not add a separate health dependency. Verify the
existing API health endpoint and inspect only the approved karaoke service:

```bash
curl -fsS https://<public-host>/api/vkara/health
docker compose --profile api ps
docker logs --tail=200 vkara-api
```

Do not expose the catalog, Redis, PostgreSQL, or admin ports through Cloudflare
Tunnel. Browser microphone testing must be performed from an HTTPS origin (or a
localhost development origin) and should cover permission grant, permission
denial, pause, track change, Stop, and refresh.

The TV-owned score release gate is run locally on Apple Silicon macOS before
deployment:

| Check | Result |
| --- | --- |
| `bun run test` | Pass; 162 files / 862 tests |
| `bun run typecheck` | Pass; API + web |
| `bun run lint` | Pass; 14 tasks |
| `bun run build` | Pass; API + web, 14 static pages, TV verification OK |
| `git diff --check` | Pass |

The TV-owned change has not been deployed to Oracle in this pass. Therefore
external HTTPS/API/WSS smoke checks and physical-TV microphone/singing QA are
still pending and must not be reported as passed until they are run against the
new release.

## Rollback

Rollback is a configuration change and does not require deleting the catalog or
touching room data:

```dotenv
VKARA_SINGING_SCORE=false
NEXT_PUBLIC_VKARA_SINGING_SCORE=false
```

Restart the API and rebuild/restart the web image when the public flag changes.
The API route then disappears and the web panel is absent. If a code rollback
is required, restore the previous application image/commit while leaving Redis,
PostgreSQL, and the read-only catalog mount untouched. Verify `/health`, room
creation, WebSocket reconnect, queue add, and YouTube playback after rollback.

## Current limits and release decision

- The detector is a lightweight monophonic autocorrelation MVP, not a studio
  tuner or an AI vocal separation model. Noise, harmony, timing drift, and
  browser/device behavior can affect the score.
- There is no automatic melody extraction, server-side scoring, lyrics display,
  leaderboard, or persistent score history in this phase.
- No reference catalog is bundled. The exact-reference API flag remains off;
  ordinary songs use the browser-local performance fallback.
- Production remains on the previously deployed release until this branch has
  passed the local release gate and a separate deployment is explicitly run.
- The new score flow requires manual QA on the actual TV/browser: grant
  microphone access, sing, stop, change tracks, pause, reconnect the phone, and
  confirm the result appears on TV only.
