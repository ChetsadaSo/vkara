# Thai Karaoke Party — Phase 6 AI singing score

**Date:** 2026-10-25
**Status:** Approved implementation direction for a feature-flagged MVP

## Intent

Give a singer an honest, low-resource score for a song only when Thai Karaoke
Party has a rights-confirmed reference melody for that exact video. The first
slice is a browser-local pitch and timing analyzer that works from the phone
remote while the TV continues to play the existing YouTube iframe.

The feature is deliberately opt-in. With either feature flag disabled, the
existing room, queue, search, WebSocket, and YouTube playback paths are
unchanged.

## Goals

- Ask for microphone permission only after the singer taps Start.
- Analyze pitch frames in the browser without `MediaRecorder`, upload, or
  permanent microphone storage.
- Compare frames with a bounded, versioned reference melody made from
  rights-confirmed MIDI/manual note data.
- Show overall, pitch, and timing percentages after Stop or when the active
  song changes.
- Apply an explicit local latency offset so the singer can calibrate their
  device without changing room playback.
- Return `Unsupported` when the current video has no catalog reference.
- Keep the scoring math pure and independently testable.
- Keep all routes and UI hidden by default and document how a private catalog
  is enabled later.

## Non-goals and anti-goals

- Do not download, proxy, extract, or transform YouTube/TikTok media.
- Do not infer a melody from captions, search metadata, or an iframe.
- Do not send microphone samples or recordings to the API.
- Do not claim studio-grade accuracy or score songs without a reference.
- Do not add accounts, public score sharing, leaderboards, or a worker in this
  phase.
- Do not enable the feature in Oracle Production as part of this implementation.

## Approaches considered

1. **Server-side audio scoring.** Rejected because microphone audio would leave
   the device and the Oracle VM would carry unnecessary CPU/privacy load.
2. **A large browser pitch/MIDI dependency.** Rejected for this MVP because it
   increases bundle and compatibility risk without solving the reference-data
   boundary.
3. **Browser-local analyzer with a server reference catalog.** Selected. A
   small autocorrelation detector and pure scorer keep the feature portable;
   an API endpoint exposes only exact catalog entries when the flag is enabled;
   the web client retains frames and results in memory only.

## Design

### Reference melody contract

`packages/singing-score` owns the reference and score types. A reference is a
bounded list of notes with `startMs`, `endMs`, and MIDI note number, plus a
stable `id`, `videoId`, duration, and rights/source label. The API loads a
private JSON catalog from `VKARA_SINGING_REFERENCE_CATALOG_PATH` and serves an
exact `videoId` lookup. The route returns `supported: false` when the catalog
has no matching reference.

The catalog is an operator-provided input, not generated from YouTube. Invalid
or oversized entries are rejected at load/parse time. No catalog path or
filesystem location is exposed in the HTTP response.

### Scoring

The browser converts each analyzer frame to a pitch sample containing a
timestamp, frequency, and confidence. The pure scorer compensates latency by
subtracting the configured local offset from sample timestamps, matches
samples to reference-note windows, scores cents error for pitch, scores onset
error for timing, and returns rounded pitch/timing/overall percentages plus
matched-note counts. Missing samples score zero for that reference note.

The MVP uses a 70% pitch / 30% timing weighted overall score and documents the
heuristic nature of this value. A later phase may replace the detector or
calibration without changing the reference/result contract.

### Browser session

`useSingingScore` requests `getUserMedia({ audio: ... })` only on Start,
connects an `AnalyserNode`, estimates pitch with autocorrelation on animation
frames, and stops all tracks and closes the `AudioContext` on Stop/unmount.
It stores only bounded pitch frames in React refs. It starts its timeline at
the room's current playback time and applies the singer's latency offset.

`SingingScorePanel` lives in device settings. It looks up the current room
video, shows Unsupported without a reference, exposes Start/Stop and a small
latency calibration input, and finalizes a result in memory. A track change
automatically finalizes the previous session; a paused room does not request
the microphone.

### Flags and operations

- API: `VKARA_SINGING_SCORE`, default off.
- Web: `NEXT_PUBLIC_VKARA_SINGING_SCORE`, default off.
- Catalog: `VKARA_SINGING_REFERENCE_CATALOG_PATH`, default unset.

The feature is not added to the Phase 7 Oracle image in this phase. The
existing production image remains the rollback target. If enabled later, the
catalog must be mounted as a private read-only file and the API flag and web
build flag must be enabled together.

## Verification

- Unit tests for reference validation, latency compensation, pitch matching,
  timing matching, missing samples, and score rounding.
- API route tests for disabled, supported, missing, invalid, and bounded
  catalog responses.
- Browser-pure tests for autocorrelation pitch detection and feature-flag
  defaults.
- Full repository test, typecheck, lint, and production build checks.
- Compose/config checks and a manual browser permission check if a browser
  session is available; no Production enablement without a separate approval.

## Known limits after this phase

- A reference catalog must be prepared by the operator; no catalog is bundled.
- Autocorrelation is intentionally conservative and may report no pitch for
  noise, harmony, or low-volume input.
- Timing is measured from detected pitch onset and is not a substitute for a
  calibrated audio interface.
- The score is a heuristic aid, not a certified vocal assessment.
