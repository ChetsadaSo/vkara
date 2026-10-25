# Thai Karaoke Party — Phase 5 implementation plan

**Goal:** Add a feature-flagged, rights-confirmed local audio separation MVP
without touching YouTube playback or requiring an AI worker for normal rooms.

**Constraints:** Continue in `codex/release-oracle`; no Oracle/Cloudflare
changes; no secrets; use `apply_patch`; TDD for code changes; keep the flag
off by default and keep the worker on an opt-in private Compose profile.

## Task 1 — configuration and upload contract

- Add API/web feature flags and bounded limits.
- Add pure upload validation for rights confirmation, extension/MIME, magic
  bytes, and maximum size.
- Add tests for accepted/rejected files and safe defaults.

## Task 2 — API job boundary

- Add private storage helpers and Redis job state/queue helpers.
- Add upload, status, cancel, and protected output endpoints.
- Enforce per-job bearer token by hash and never expose storage paths.
- Add route tests with a fake Redis/storage seam.

## Task 3 — optional worker and operations

- Add a Python Demucs worker that consumes the Redis list and writes only the
  two fixed WAV outputs.
- Add an opt-in private Compose profile with resource limits, restart policy,
  no public port, and a cleanup command/documentation.
- Keep the worker independently deployable and disabled by default.

## Task 4 — local player and release verification

- Add an opt-in web panel for upload, rights confirmation, status polling, and
  local vocals/accompaniment playback.
- Add Thai/English copy and tests for the state machine.
- Run repository tests, typecheck, lint, web/API builds, and Compose config.
- Document that no external worker/Oracle/mobile QA was run locally.
