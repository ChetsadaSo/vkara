# Thai Karaoke Party — Phase 5 AI vocal separation

**Date:** 2026-10-25  
**Status:** Implementation direction for a feature-flagged MVP

## Scope

Phase 5 adds an opt-in local-file workflow for audio that the user is allowed
to process. It never downloads, extracts, proxies, or transforms YouTube or
TikTok media. The existing iframe playback path remains unchanged.

The first release is intentionally a safe vertical slice:

- upload MP3, WAV, or FLAC after an explicit rights confirmation;
- validate size, extension, MIME, and magic bytes at the API boundary;
- persist a bounded job record and input/output files under a private storage
  directory;
- enqueue work on a private Redis list so a separate worker can consume it;
- expose `queued`, `processing`, `completed`, and `failed` status;
- run Demucs only in an optional worker container, never in the web/API process;
- play returned vocals or accompaniment with a browser-local `<audio>` player;
- expire jobs/files automatically and enforce a small per-guest concurrency and
  storage budget;
- keep every route disabled unless the Phase 5 flag is enabled.

The MVP does not provide account auth, public media sharing, microphone scoring,
YouTube ingestion, or a promise that a separation succeeds for every codec.

## Safety boundary

The client must send `rightsConfirmed=true` and the API records that the user
confirmed the upload is theirs or that they have permission to process it.
This is an acknowledgement, not a legal determination. The API rejects files
outside the allowlist, never trusts the original filename as a path, and never
logs the file name, token, storage path, or audio bytes.

## Queue contract

Redis key `vkara:vocal-separation:queue` stores JSON job envelopes. Job state is
stored under `vkara:vocal-separation:job:<id>` with a TTL. The worker receives
only the random job ID and private relative input path; it updates state and
writes fixed output names (`vocals.wav`, `accompaniment.wav`) beneath the job
directory. A worker may run on another private host if it can reach Redis and
the shared storage volume.

## Rollback

The flag defaults off. Disabling it makes new routes return `404`/`disabled`
and does not affect rooms, YouTube search, Redis room state, or PostgreSQL user
data. Existing job directories can be removed by the cleanup command after a
retention decision; no database reset is required.
