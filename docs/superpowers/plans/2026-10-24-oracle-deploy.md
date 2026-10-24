# Oracle Cloud Thai Karaoke Party Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deploy the tested Thai Karaoke Party release to the existing Oracle Cloud VM behind HTTPS/WSS through an existing or newly scoped Cloudflare Tunnel without disturbing unrelated services.

**Architecture:** Use the repository's `aio` image as the smallest production footprint: Caddy exposes one private host port, Next.js serves the UI, Elysia serves REST/WebSocket traffic, and Redis remains bound inside the container. Cloudflare Tunnel terminates public HTTPS/WSS and forwards only the karaoke origin to the AIO port; Redis, PostgreSQL, Docker, and admin ports remain private.

**Tech Stack:** Bun 1.3.13, Next.js 15, Elysia, Redis 7, Caddy 2, Docker Compose, Oracle Cloud VM, Cloudflare Tunnel.

**Spec:** `docs/architecture/thai-karaoke-party.md` plus the user-provided Oracle Cloud deployment requirements in the current task.

## Global Constraints

- Use the existing Oracle Cloud VM; do not create a new VM.
- Do not remove containers, volumes, firewall rules, DNS records, tunnels, or configuration belonging to other services.
- Do not expose Redis, PostgreSQL, Docker, or admin ports publicly.
- Do not deploy a build that fails tests, typecheck, lint, or production build.
- Keep AI/TikTok/Whisper workers disabled unless required by the minimum karaoke flow.
- Never print credentials, tokens, cookies, or secret values in logs or reports.
- Preserve YouTube iframe playback; never download, extract, split, mix, or stitch YouTube audio.

## Review Focus

- Existing VM port/container collisions: deploy only to an unused, explicitly identified karaoke scope.
- ARM64 compatibility: verify the selected image/platform and native Bun/Chromium build before starting it.
- Tunnel routing: verify HTTPS and WebSocket forwarding without changing unrelated hostnames.
- Redis restart behavior: verify the karaoke data volume and container restart preserve the expected state.
- Release rollback: record the deployed commit/image and keep a previous known-good target available.

### Task 1: Production Container Hardening

**Files:**
- Modify: `docker-compose.yml`
- Modify: `containers/aio/supervisord.conf`
- Modify: `containers/aio/.env.example`
- Test: `containers/README.md` and `containers/aio/README.md` documentation consistency

- [ ] Add a named Redis data volume to the AIO service without publishing Redis.
- [ ] Enable Redis append-only persistence and a bounded snapshot policy under `/data`.
- [ ] Add an HTTP healthcheck against the AIO public health endpoint and keep `restart: unless-stopped`.
- [ ] Document the production URL, disabled experiments, volume, healthcheck, and rollback expectations without adding secrets.
- [ ] Validate the Compose model and run the repository test/typecheck/lint/build suite.
- [ ] Commit as `chore(deploy): harden aio runtime for production`.

### Task 2: Release Candidate

**Files:**
- Git metadata only; no feature files.

- [ ] Confirm the working tree is clean and the current branch contains the completed Phase 0–3 work.
- [ ] Create `codex/release-oracle` from the tested commit if it does not already exist.
- [ ] Record the exact release commit and image tag; do not deploy from a moving development branch.
- [ ] Re-run all required checks on the release branch.

### Task 3: Read-Only Oracle and Cloudflare Audit

**Files:**
- No repository files.

- [ ] Inspect the existing OCI VM identity, OS, architecture, CPU/RAM, storage, public/private addresses, Docker/Compose versions, active containers, ports, and volumes.
- [ ] Inspect existing Cloudflare Tunnel names/routes and identify one unused hostname; do not alter any route during discovery.
- [ ] If browser sessions are expired and no CLI/SSH credential is available, pause and request the user to log in interactively without sharing credentials.

### Task 4: Scoped Production Deployment

**Files:**
- Remote Oracle host only, after Task 3 identifies the target.

- [ ] Transfer or build only the release source/image for the karaoke scope.
- [ ] Configure a private AIO host port, production `PUBLIC_APP_URL`, and disabled experiments; do not expose internal stores.
- [ ] Start or update only the karaoke Compose project with a named project/volume and restart policy.
- [ ] Configure the selected Cloudflare hostname/tunnel route to the karaoke private origin, preserving unrelated routes.
- [ ] Verify service health, container health, and restart behavior before announcing availability.

### Task 5: External Acceptance and Handoff

**Files:**
- Update `docs/architecture/thai-karaoke-party.md` only if deployment facts need recording.

- [ ] Test the public URL over HTTPS and the WebSocket over WSS from outside the VM.
- [ ] Test room creation, QR/join flow, YouTube search, queue add, player playback, automatic next song, phone controls, multi-user room, refresh, and container restart.
- [ ] Capture evidence for the URL, deployed commit/image, container list, health checks, and any browser/server errors.
- [ ] Document restart/log/rollback commands and remaining limitations without exposing secrets.

