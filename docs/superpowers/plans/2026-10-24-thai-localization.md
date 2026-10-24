# Thai Localization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a complete Thai UI to vkara while preserving the existing English/Vietnamese routes, room links, TV layout, and locale-aware browser behavior.

**Architecture:** Extend the existing `next-international` locale maps and the centralized `locale-path` helpers. Thai is the installation default at `/` and is also addressable at `/th`; Vietnamese and English remain explicit at `/vi` and `/en`. No API, Redis, WebSocket, or queue contract changes are required.

**Tech Stack:** Bun 1.3-compatible workspace, Next.js 15, React 19, `next-international`, TypeScript, Vitest, Turborepo.

**Spec:** `docs/superpowers/specs/2026-10-24-thai-karaoke-party-design.md`

## Global Constraints

- Use the existing `next-international` integration; do not add a translation dependency.
- Keep English and Vietnamese dictionaries and their public routes working.
- Add Thai with the same translation keys as English and Vietnamese; missing Thai keys are a failure.
- Preserve room IDs, invite query parameters, WebSocket behavior, embedded YouTube playback, and TV routes.
- Never download, transform, or re-stream YouTube media.
- Run test, typecheck, lint, and build after implementation.

## Review Focus

- A path containing `/vi` must no longer redirect into Thai; it must render Vietnamese. Add explicit `/vi` path tests.
- Switching locale on a room URL must preserve query parameters. Add a path/helper test that covers a room query string at the caller boundary.
- Thai speech input must use Thai language tags rather than the English fallback. Add mapping tests.
- YouTube iframe and SEO locale tags must be Thai-specific. Add embed and metadata/structured-data assertions.
- Every translation key must exist in Thai and retain interpolation placeholders. Add dictionary parity tests.

---

### Task 1: Locale registry and public URL contract

**Files:**
- Modify: `apps/web/src/lib/locale-path.ts`
- Modify: `apps/web/src/locales/client.ts`
- Modify: `apps/web/src/locales/server.ts`
- Modify: `apps/web/src/middleware.ts`
- Modify: `apps/web/src/hooks/use-change-locale.ts`
- Modify: `apps/web/src/components/language-switcher.tsx`
- Modify: `apps/web/src/components/pages/tv/tv-settings-panel.tsx`
- Test: `apps/web/tests/lib/locale-path.test.ts`

**Interfaces:**
- Produces `AppLocale = 'th' | 'vi' | 'en'`, `DEFAULT_APP_LOCALE = 'th'`, and public roots `/`, `/vi`, `/en`, `/th`.
- Consumers continue to use `buildLocalePrefixedPath`, `buildLocaleSharePath`, `buildTvPublicPath`, and the `next-international` hooks without new APIs.

- [ ] **Step 1: Write failing path tests** for Thai membership, Thai default root, explicit `/vi` and `/en` roots, `/th` stripping, and locale switching from a nested route.
- [ ] **Step 2: Run `bun run test -- apps/web/tests/lib/locale-path.test.ts`** and verify the new assertions fail against the two-locale registry.
- [ ] **Step 3: Extend the locale registry** and all existing locale maps/loaders/options to include `th`; update middleware so explicit `/vi` remains Vietnamese and root/default routing is Thai.
- [ ] **Step 4: Run the focused path tests** and verify they pass.
- [ ] **Step 5: Commit** with `git add apps/web/src apps/web/tests/lib/locale-path.test.ts && git commit -m "feat(web): add Thai locale routing"`.

### Task 2: Thai dictionary and translation parity

**Files:**
- Create: `apps/web/src/locales/th.ts`
- Test: `apps/web/tests/lib/locales.test.ts`

**Interfaces:**
- Produces the default dictionary export consumed by `next-international`.
- Thai keys and `{placeholder}` names must exactly match `en.ts` and `vi.ts`.

- [ ] **Step 1: Write a failing dictionary parity test** that imports all three dictionaries, compares key sets, and compares placeholder sets per key.
- [ ] **Step 2: Run the focused dictionary test** and verify it fails because `th.ts` is absent.
- [ ] **Step 3: Create `th.ts`** with Thai translations for every existing UI, error, toast, room, queue, search, settings, playlist, TV, accessibility, SEO, and recovery key; preserve interpolation placeholders exactly.
- [ ] **Step 4: Run the dictionary test** and verify keys/placeholders match.
- [ ] **Step 5: Commit** with `git add apps/web/src/locales/th.ts apps/web/tests/lib/locales.test.ts && git commit -m "feat(web): add Thai translations"`.

### Task 3: Locale-specific browser and SEO behavior

**Files:**
- Modify: `apps/web/src/lib/speech-recognition.ts`
- Modify: `apps/web/src/lib/youtube-embed-locale.ts`
- Modify: `apps/web/src/lib/seo/metadata.ts`
- Modify: `apps/web/src/lib/seo/structured-data.ts`
- Modify: `apps/web/src/lib/agent-invite-instructions.ts`
- Test: `apps/web/tests/lib/speech-recognition.test.ts`
- Test: `apps/web/tests/lib/youtube-embed-locale.test.ts`
- Test: `apps/web/tests/lib/seo-locale.test.ts`

**Interfaces:**
- `localeToSpeechLanguage('th') -> 'th'`.
- `localeToSpeechRecognitionLang('th') -> 'th-TH'`.
- `youtubeEmbedHl('th') -> 'th'`.
- Metadata and JSON-LD expose Thai language codes and Thai alternates.

- [ ] **Step 1: Write failing tests** for Thai speech tags, YouTube `hl`, Open Graph locale, structured-data language, and Thai alternate URLs.
- [ ] **Step 2: Run focused tests** and verify the Thai cases fail.
- [ ] **Step 3: Implement the smallest locale mappings** and replace binary `vi`/`en` conditionals with explicit locale maps.
- [ ] **Step 4: Run focused tests** and verify they pass.
- [ ] **Step 5: Commit** with `git add apps/web/src/lib apps/web/tests/lib && git commit -m "feat(web): localize Thai browser and SEO metadata"`.

### Task 4: Full verification and documentation

**Files:**
- Modify: `README.md`
- Modify: `docs/README.md`
- Test: existing web and shared test suites

- [ ] **Step 1: Update user-facing language links and self-host notes** to include Thai without changing attribution or YouTube legal notices.
- [ ] **Step 2: Run `bun run test`** and verify all tests pass.
- [ ] **Step 3: Run `bun run typecheck`** and verify both API and web typechecks pass.
- [ ] **Step 4: Run `bun run lint`** and verify all workspace lint tasks pass.
- [ ] **Step 5: Run `bun run build`** and verify `/`, `/th`, `/vi`, `/en` and TV static generation complete.
- [ ] **Step 6: Review `git diff --check`, `git status`, and the generated route summary**; record any Docker/Oracle checks that remain blocked by the stopped local daemon.
- [ ] **Step 7: Commit** with `git add README.md docs/README.md docs/architecture docs/superpowers && git commit -m "docs: record Thai karaoke architecture and phase plan"`.

