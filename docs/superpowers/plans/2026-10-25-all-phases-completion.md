# Thai Karaoke Party — All Phases Completion Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Verify and release every implemented phase, enable safe guest persistence, and leave experimental AI features ready but disabled by flag.

**Architecture:** Treat the existing `codex/release-oracle` application as the release candidate and use the isolated `vkara-phase6-singing-score` worktree for release documentation and any narrowly scoped test fixes. Validate PostgreSQL and backup/restore on a private disposable target before changing the Oracle karaoke stack. Keep production on a tagged image with the previous healthy image available for rollback.

**Tech Stack:** Bun, TypeScript, Vitest, Next.js, Elysia, Redis, PostgreSQL, Docker Compose, Oracle VM, Cloudflare Tunnel, and browser smoke checks.

**Spec:** `docs/superpowers/specs/2026-10-25-all-phases-completion-design.md`

## Global Constraints

- Preserve the existing karaoke room and YouTube iframe boundary.
- Do not expose Redis, PostgreSQL, admin ports, secrets, or bearer tokens.
- Do not remove or restart unrelated Oracle services.
- Use `apply_patch` for repository edits and follow TDD for source changes.
- Do not claim an external, mobile, worker, or microphone check without evidence.
- Keep Phase 5 and Phase 6 disabled in Production unless their explicit rights/resource gates are met.

## Review Focus

- PostgreSQL failure must degrade guest data only, not live karaoke.
- Migration reruns and checksum protection must be safe.
- Backup/restore must not drop a selected target.
- Guest/share tokens must not appear in logs or persisted as plaintext.
- A release restart must recover HTTPS, WSS, room creation, and queue behavior.

### Task 1: Create the completion ledger and release audit

**Files:**

- Create: `.superpowers/sdd/2026-10-25-all-phases-completion/progress.md`
- Modify: this plan only as tasks complete
- Test: existing repository baseline

- [x] **Step 1: Record the clean branch, release commit, and phase status.**
- [x] **Step 2: Run the full local CI gate and record exact results.**
- [x] **Step 3: Commit the completion design/plan and ledger.**

### Task 2: Prove the Phase 4 private database path

**Files:**

- Test/inspect: `apps/api/src/persistence/*`, `scripts/db-*.sh`, `docker-compose.user-data.yml`
- Modify only if a focused failing test finds a real defect
- Record: `docs/deploy/thai-karaoke-party-phase4.md`

- [x] **Step 1: Add a focused failing test for every discovered migration/backup contract gap, if any.**
- [x] **Step 2: Run the test RED, make the smallest fix, then run it GREEN.**
- [x] **Step 3: Start only an isolated private PostgreSQL target, apply migrations twice, exercise identity/favorite/history/playlist/share permissions, and verify health.**
- [x] **Step 4: Create a custom-format backup, restore it into a new target, rerun migrations, and compare health/row counts.**
- [x] **Step 5: Record the exact evidence without writing credentials or tokens.**

### Task 3: Release Phase 4 to Oracle safely

**Files:**

- Modify: release-only environment/Compose state on the Oracle VM, never committed secrets
- Record: `docs/deploy/thai-karaoke-party-oracle.md`, `docs/deploy/thai-karaoke-party-phase4.md`

- [x] **Step 1: Inspect VM architecture/resources, current karaoke containers, volumes, ports, tunnel routes, and free disk.**
- [x] **Step 2: Create a private PostgreSQL service and durable volume with no host port; preserve the current image as rollback.**
- [x] **Step 3: Enable only Phase 4 runtime persistence and restart the approved karaoke stack.**
- [x] **Step 4: Verify health reports Redis and user data up, PostgreSQL is private, and unrelated containers are unchanged.**
- [x] **Step 5: Run external HTTPS/WSS/room/queue/refresh smoke checks and retain the old image for rollback.**

### Task 4: Close Phase 5/6 and release documentation gaps

**Files:**

- Modify: `README.md`, `docs/README.md`, phase operations notes, architecture/release record
- Test: Compose config, worker syntax/contract checks, singing-score and vocal-separation suites

- [x] **Step 1: Verify Phase 5 worker/config contracts without enabling the worker in Production.**
- [x] **Step 2: Verify Phase 6 catalog/route/privacy contracts and keep both flags off.**
- [x] **Step 3: Update user-facing and operator documentation to say what is live, what is opt-in, and how to roll back.**
- [x] **Step 4: Run the complete release gate and record all skipped external scenarios explicitly.**

### Task 5: Final whole-branch review and handoff

- [x] **Step 1: Review the diff, branch, image tag, health evidence, and rollback path.**
- [x] **Step 2: Fix any critical/important release issue with a test-first change.**
- [x] **Step 3: Commit the release record and report the live URL, status, features, limits, restart, and log commands.**
