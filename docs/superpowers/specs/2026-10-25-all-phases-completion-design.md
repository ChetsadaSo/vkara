# Thai Karaoke Party — All Phases Completion Design

## Goal

Finish the remaining release work for Phases 4–8 while preserving the already
working Thai/English karaoke room, YouTube search, queue, QR, WebSocket, and
Oracle deployment.

## Current state

- Phases 0–3 are implemented and covered by the repository regression suite.
- Phase 4 guest data, history, favorites, playlists, share links, and optional
  PostgreSQL persistence are implemented but require a real private database
  migration/backup/restore check before production enablement.
- Phase 5 local vocal separation is implemented as an opt-in, rights-confirmed
  MVP. It stays disabled because the ARM VM is resource constrained and the
  optional Demucs worker is not needed for normal YouTube rooms.
- Phase 6 browser-local singing score is implemented as an opt-in MVP. It stays
  disabled until a rights-confirmed reference catalog and real microphone QA
  exist.
- Phase 7 Oracle/Cloudflare deployment is live at `https://karaoke.surerod.com`.
- Phase 8 needs one release gate that records automated, private-database, and
  external smoke evidence without claiming tests that were not run.

## Decisions

1. Keep Redis as the live room source of truth. PostgreSQL is additive and
   private; a database outage must not stop rooms, search, queue, or playback.
2. Enable Phase 4 persistence only after an isolated migration and backup/
   restore check passes, then deploy it as a new tagged release with rollback
   image retained.
3. Keep Phase 5 and Phase 6 flags off in Production. “Complete” means the code,
   contracts, tests, and operations are ready; rights-sensitive or resource-
   heavy experiments are not silently enabled.
4. Do not change unrelated Oracle containers, ports, DNS routes, Redis data, or
   Cloudflare services.
5. Do not download, proxy, extract, or transform YouTube media.

## Completion evidence

The final release record must include the commit/image, container and health
state, private database status if enabled, backup/restore result, public HTTPS
and WSS smoke result, browser guide result, feature flags, rollback image, and
explicitly untested mobile microphone/audio-worker scenarios.
