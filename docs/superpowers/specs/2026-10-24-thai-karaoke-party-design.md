# Thai Karaoke Party Design

**Date:** 2026-10-24  
**Scope:** Phase 1 — Thai localization on the existing vkara application

## Intent

Extend the upstream vkara karaoke party app for Thai users while preserving its existing shared TV player, QR room join, phone remote, YouTube embed, WebSocket synchronization, English UI, and Vietnamese UI. The first vertical slice is deliberately limited to localization so it can be shipped and verified independently before changing search or queue semantics.

## Current state found in Phase 0

- The repository is a Bun workspace using Turborepo, Next.js 15, React 19, Elysia, Redis, and Vitest.
- The web app uses `next-international`; dictionaries are `apps/web/src/locales/en.ts` and `vi.ts`.
- Locale routing is centralized in `apps/web/src/lib/locale-path.ts` and `apps/web/src/middleware.ts`.
- The root locale is currently Vietnamese (`/`), English is `/en`, and `/vi` is a legacy redirect to `/`.
- `apps/web/src/app/[locale]` owns normal and TV pages; metadata, YouTube embed language, speech recognition, QR invite paths, and language switching already consume the locale type.
- Phase 0 baseline on the clean upstream branch: 709 tests passed, typecheck passed, lint passed, and production build passed on Apple Silicon arm64.

## Goals

- Add a complete `th` dictionary with the same keys as English and Vietnamese.
- Add Thai to the type-safe locale registry, route generation, middleware, language switcher, settings UI, speech-recognition language mapping, YouTube embed locale, SEO metadata, structured data, and share paths.
- Make Thai the default locale for this installation while keeping explicit `/vi` and `/en` URLs working.
- Keep room IDs, query strings, invite links, WebSocket behavior, and existing non-Thai URLs functional.
- Add focused tests for dictionary parity, locale path behavior, and Thai route generation.

## Non-goals

- No YouTube search-ranking change, audio download, stream proxy, or media transformation.
- No queue data-model change, PostgreSQL migration, AI worker, authentication, or Oracle/Cloudflare mutation in this phase.
- No replacement of `next-international` and no new translation dependency.

## Anti-goals

- Do not silently fall back to English for missing Thai keys.
- Do not break `/en`, `/vi`, `/tv`, room query parameters, or QR invite links.
- Do not change upstream playback or WebSocket contracts as part of localization.

## Approach

Use the existing `next-international` integration. Add `th` to the existing locale maps and copy the English key shape into a Thai dictionary with human-readable Thai text. Keep the locale URL contract explicit: Thai is the installation default and is available at `/` and `/th`; Vietnamese and English remain available at `/vi` and `/en`. Remove the old `/vi`-to-root redirect because the root now represents Thai; this preserves the old language URL instead of redirecting it to another language. All locale-aware helpers remain the single source of truth.

The language switcher remains a small data-driven list. Locale-specific browser behavior uses `th-TH` for speech recognition and `hl=th` for YouTube embeds. Metadata and JSON-LD use `th-TH`/`th_TH` and include all locale alternates.

## Constraints

- Follow the existing Bun/Next.js monorepo conventions and do not add a dependency for translation.
- Preserve MIT attribution and the upstream YouTube embedded-player legal boundary.
- Every changed phase must pass test, typecheck, lint, and build.
- Secrets, Oracle resources, billing, firewall rules, and existing production services remain untouched.

## Later phases

After this slice is green, continue as separate, testable phases: rule-based Thai YouTube search ranking and provider boundaries; singer-aware queue and fair scheduling; PostgreSQL favorites/history/playlists; rights-confirmed local-file AI processing; optional melody scoring; and ARM64 Oracle deployment hardening. Each phase gets its own design/plan and migration boundary.

