# Security Summary

## Overview

A comprehensive end-to-end security diagnosis, full remediation, and live verification pass was completed across the JottingLabs client application, Express API server, Linux kernel code execution sandbox, Admin Operations Console, Canvas Embed SDK, Headless CMS API, Supabase PostgreSQL schema, and all 964 installed npm packages. Every actionable vulnerability identified in the diagnosis—including code-runner host/network isolation, secret file permissions, transitive package advisories, database entitlement triggers, CORS/XSS hardening, and active security diagnostics—has been fixed and verified.

### Reviewed & Hardened Files

- `server.ts`
- `src/server/processSandbox.ts`
- `src/server/adminRoutes.ts`
- `src/server/adminStore.ts`
- `src/server/canvasApiRoutes.ts`
- `src/server/cmsRoutes.ts`
- `src/lib/supabase.ts`
- `src/utils/offlineStorage.ts`
- `src/utils/htmlSanitizer.ts`
- `src/utils/latexSolver.ts`
- `src/components/ControlledContentEditable.tsx`
- `src/components/InteractiveBlock.tsx`
- `src/components/JottingSettingsModal.tsx`
- `src/components/admin/AdminUsersModule.tsx`
- `src/components/HomescreenLiveShowcaseViews.tsx`
- `src/server/studioRoutes.ts`
- `src/server/collabWsServer.ts`
- `src/server/workspaceSyncHarness.ts`
- `src/lib/studioApiClient.ts`
- `src/lib/workspaceSyncClient.ts`
- `src/App.tsx`
- `Dockerfile`, `render.yaml`, `.env.example`, `.gitignore`, `.dockerignore`
- `supabase_schema.sql`
- `package.json`
- `.env.example`
- `src/__tests__/processSandbox.test.ts`
- `src/__tests__/securityHardening.test.ts`

### Issues Resolved

| Severity | Area | Finding | Resolution |
| --- | --- | --- | --- |
| Critical | Code Runner OS, Network & Filesystem Isolation (`src/server/processSandbox.ts`, `server.ts`) | C, C++, Python, and Node.js snippets executed in the same OS user and network namespace as the Express server, allowing user code to reach loopback/cloud-metadata networks or read local server state files. | Layered Linux kernel isolation (`unshare --net` → `prlimit` → `setpriv --reuid=65534 --regid=65534 --clear-groups --no-new-privs`) across compilation and batch/interactive execution, locked secret stores and `.env*` files to `0o700`/`0o600` on startup (`hardenServerSecretPermissions`), isolated temporary workspaces per run (`prepareIsolatedExecDir` / `writeIsolatedExecFile`), upgraded interactive timeouts/disconnects to `killProcessTree`, and added optional external worker delegation (`CODE_RUNNER_SANDBOX_URL`). |
| High | Database Plan Entitlements (`supabase_schema.sql`) | `handle_new_user()` trusted client-supplied signup metadata for `plan_tier`, and RLS update policies allowed authenticated users to modify `profiles.plan_tier`, `profiles.monthly_item_limit`, and `user_app_state.user_plan`. | Hardcoded `'free'` on signup and added `BEFORE INSERT OR UPDATE` protection triggers (`trg_protect_profile_entitlements`, `trg_protect_user_app_state_entitlements`) restricting entitlement changes strictly to backend `service_role` calls. |
| High | Hosted Embed SDK Script Injection (`src/server/canvasApiRoutes.ts`) | `GET /sdk/jottinglabs-canvas.js` interpolated unvalidated `X-Forwarded-Host` and `X-Forwarded-Proto` headers directly into a cached JavaScript string literal. | Added `resolveSafeOriginBase()` preferring `APP_URL` with strict protocol and hostname validation and serialized the origin with `JSON.stringify()`. |
| High | Cross-Origin Policy Bypass (`server.ts`) | Global CORS checks used `.startsWith(APP_URL)` prefix matching and permitted wildcard `*.run.app` / `*.onrender.com` origins with credentials even in production. | Replaced prefix matching with exact parsed `URL.origin` equality and restricted localhost/preview allowances strictly to non-production environments. |
| High | Rich Editor DOM Sanitization (`src/components/ControlledContentEditable.tsx`) | Four `innerHTML` hydration writes bypassed `sanitizeRichHtml(...)`, and formula copy injected raw KaTeX HTML into `document.body`. | Wrapped all remaining `markdownToRichHtml(...)` writes in `sanitizeRichHtml(...)` and eliminated raw DOM injection from formula copy. |
| High | Transitive Dependency Advisories (`package.json`) | `bun audit` reported 16 advisories (2 high, 8 moderate, 6 low) across nested `dompurify`, `ws`, `katex`, `css-what`, `minimatch`, and `glob` transitive packages. | Added verified `"overrides"` in `package.json` pinning patched releases (`dompurify@^3.5.0`, `ws@^8.23.0`, `katex@^0.19.1`, `css-what@^8.1.0`, `minimatch@^11.0.8`, `glob@^14.0.6`), bringing `bun audit` to `0 vulnerabilities` across all 964 packages. |
| High | Code Runner Filename Validation & Kill-Switch (`server.ts`) | C/C++, Python, and JS filenames permitted traversal segments (`.`, `..`) or runtime collisions; the Admin `codeRunner` kill-switch was not enforced on API routes; interactive sessions lacked per-user concurrency caps. | Added strict `sanitizeSourceFileName()` and `sanitizeScriptFileName()`, enforced `featureFlags.codeRunner` (`503` when disabled) across all execution endpoints, and capped interactive sessions at `2` per user / `20` globally (`429`). |
| High | Hardcoded Credentials, Personal Emails & Fake Auth Defaults (`server.ts`, `src/lib/supabase.ts`, `src/server/adminStore.ts`, `src/server/canvasApiRoutes.ts`, `src/components/JottingSettingsModal.tsx`, `Dockerfile`, `render.yaml`) | Personal Gmail allowlists, primary owner defaults, a hardcoded `JottingSettingsModal` logged-in profile, personal Render URLs, and `VITE_DEVELOPER_EMAIL` build args exposed privilege configuration in client/server code. | Removed all hardcoded personal emails and fake login defaults; introduced server-only env allowlists (`ADMIN_EMAILS`, `DEVELOPER_EMAILS`, `PRO_GRANTED_EMAILS`, `PRIMARY_OWNER_EMAIL`), added `GET /api/auth/capabilities` so client privilege checks verify against the server session, removed `VITE_DEVELOPER_EMAIL` from Docker/Render builds, and updated `.gitignore` / `.dockerignore` for `.jottinglabs-*` state directories. |
| Critical | JottingLabs Developer-Only Isolation & Out-of-Bounds Boundary (`src/server/studioRoutes.ts`, `src/server/collabWsServer.ts`, `src/server/workspaceSyncHarness.ts`, `src/App.tsx`, `src/lib/studioApiClient.ts`) | `/api/studio/*` and `/ws/studio` did not verify `isDeveloperAccount`, trusted spoofable `X-Studio-Dev-Email` / `?devEmail=` bypasses, left `/shared/:slug`, `/apps/sync-file`, `/apps/sync-all`, `/runs/:runId/events`, and `/bridge/bundle` open, and relied on client `localStorage` checks. | Enforced `requireAuth` + `isDeveloperAccount` (`403 JOTTINGLABS_OUT_OF_BOUNDS`) across 100% of `/api/studio/*` and `/api/agent/*` endpoints, required verified JWT + developer status on `/ws/studio` upgrades (`401`/`403`), removed `X-Studio-Dev-Email` / `?devEmail=` bypasses, upgraded SSE & bundle downloads to Bearer auth, and updated `/jottinglabs` (`?studio=jottinglabs`) to render an explicit **403 · Out of Bounds** access boundary for non-developers without loading `JottingLabsStudio`. |
| Medium | Dynamic Math Evaluation (`src/utils/latexSolver.ts`) | Local equation evaluation invoked `new Function(...)` on transformed arithmetic strings. | Replaced `new Function(...)` with a pure, depth-bounded recursive-descent math parser (`evaluateSafeMathExpression`) supporting only numbers, arithmetic operators, constants (`PI`, `E`), and allowlisted `Math` functions. |
| Medium | Public Share Enumeration, Stream Exhaustion & Diagnostics (`server.ts`, `src/server/cmsRoutes.ts`, `src/server/adminRoutes.ts`, `src/components/InteractiveBlock.tsx`) | Public share previews and `/api/v1/stream` lacked rate/subscriber caps, `InteractiveBlock` accepted unbounded resize heights, and diagnostics lacked live security verification probes. | Added `publicReadRateLimiter`, `/api/v1/stream` rate limit (`30/min`) + `100`-client cap, `[32, 12000]` px iframe height clamping, forwarded-header validation, live kernel security probes in `runSystemDiagnostics()`, and sandbox/signing-secret checks in `/api/admin/launch-readiness`. |

### Operational Reminders for Production Deployment (Render)

1. **Apply Updated Schema Triggers in Supabase**: Execute the updated `supabase_schema.sql` in the live Supabase SQL Editor so the `handle_new_user()` fix and entitlement-protection triggers are active on your hosted PostgreSQL instance.
2. **Configure Render Environment Variables**: In Render Dashboard (`render.yaml` / Service Environment), set `NODE_ENV=production`, `APP_URL`, `ALLOWED_ORIGINS`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `ADMIN_EMAILS`, `DEVELOPER_EMAILS` (your verified developer account emails), `PRO_GRANTED_EMAILS` (optional), `ADMIN_STEP_UP_PIN`, `ADMIN_SESSION_SECRET`, and `CANVAS_EMBED_SECRET`.

## PoC Verification

1. **Live Kernel Network-Namespace & Privilege-Drop Isolation (`src/server/processSandbox.ts`, `server.ts`)**:
   - Before fix: Sandboxed Python/C/Node child processes ran as the server UID (`0`) inside the host network namespace, allowing localhost connections and reads of local state files.
   - Verification trace: `buildSandboxedSpawnCommand` now chains `unshare --net` → `prlimit` → `setpriv --reuid=65534 --regid=65534 --clear-groups --no-new-privs`, and `hardenServerSecretPermissions` locks `.jottinglabs-admin`, `.jottinglabs-canvas-api`, `.jottinglabs-cms`, and `.env*` to `0o700`/`0o600`. Verified via live automated tests (`src/__tests__/processSandbox.test.ts`) and `runSystemDiagnostics()` that child processes execute as UID `65534`, receive `OSError` (`Network is unreachable`) on loopback connection attempts, receive `PermissionError` (`EACCES`) on secret file reads, and see zero sensitive keys in `os.environ`.
2. **Zero Transitive Dependency Vulnerabilities (`package.json`)**:
   - Before fix: `bun audit` reported 16 advisories including high-severity nested `dompurify` and `ws` versions.
   - Verification trace: Re-running `bun audit` after adding `"overrides"` reports `No vulnerabilities found (checked 964 packages)` while TypeScript linting, full Vite + esbuild production compilation, and Vitest all pass cleanly.
3. **Database Entitlement Self-Upgrade Prevention (`supabase_schema.sql`)**:
   - Before fix: Signup metadata `plan_tier` was copied into `profiles`, and browser RLS updates could alter plan tiers and quota limits.
   - Verification trace: `handle_new_user()` hardcodes `'free'`, and `trg_protect_profile_entitlements` / `trg_protect_user_app_state_entitlements` block client-side plan or quota mutations whenever `auth.role() <> 'service_role'`.
4. **Hosted Canvas SDK Origin Serialization & Exact CORS Enforcement (`src/server/canvasApiRoutes.ts`, `server.ts`)**:
   - Before fix: Forwarded host headers were interpolated raw into `/sdk/jottinglabs-canvas.js`, and CORS used `.startsWith(APP_URL)` plus production wildcard preview domains.
   - Verification trace: `resolveSafeOriginBase` validates hostnames strictly and `buildHostedSdkScript` serializes origins with `JSON.stringify()`; `globalCors` compares exact `new URL(origin).origin` values and disables localhost/preview allowances in production.
6. **Hardcoded Credential Removal & JottingLabs Developer-Only Boundary (`src/server/studioRoutes.ts`, `src/server/collabWsServer.ts`, `src/lib/supabase.ts`, `src/App.tsx`, `src/__tests__/securityHardening.test.ts`)**:
   - Before fix: Hardcoded developer/owner emails lived in client and server source files, `X-Studio-Dev-Email` / `?devEmail=` headers could bypass local dev checks, `/ws/studio` and selected `/api/studio/*` endpoints accepted unauthenticated or non-developer traffic, and client-side checks trusted `localStorage`.
   - Verification trace: `src/__tests__/securityHardening.test.ts` proves `isDeveloperAccount` and `isProGrantedAccount` return `false` by default without verified server capabilities, `/api/studio/*` rejects unauthenticated/header-spoofed calls with `401` and non-developer calls with `403 JOTTINGLABS_OUT_OF_BOUNDS`, and `/ws/studio` rejects missing tokens (`401`) and non-developer tokens (`403`) while accepting verified developer tokens.

---

# Phase 2 — Production Launch, Compliance, Accessibility, SEO & Render Readiness (2026-12-16)

## Overview

Following full-stack security hardening, JottingLabs completed a comprehensive production-launch pass across public legal compliance, explicit consent-gated telemetry, accessibility ("a11y"), owned media assets, per-route SEO metadata, conversion UX, and Render container build verification.

### Updated & Added Launch Files
- Legal, Consent & Corporate Disclosures: `src/lib/companyInfo.ts`, `src/lib/analytics.ts`, `src/components/CookieConsentBanner.tsx`, `src/data/unisonLegalDocs.ts`
- Dedicated Public Pages: `src/components/PublicLegalPage.tsx`, `src/components/PublicContactPage.tsx`, `src/components/ThankYouPage.tsx`, `src/components/NotFoundPage.tsx`
- Routing, Navigation, Forms & Pricing: `src/App.tsx`, `src/components/PublicLandingPage.tsx`, `src/components/LandingNavbar.tsx`, `src/components/LoginPage.tsx`, `src/components/BugFeedbackModal.tsx`, `src/components/SaasDashboardView.tsx`
- Owned Assets & Media Accessibility: `src/components/ImageSettingsPanel.tsx`, `src/components/InteractiveMindmap.tsx`, `src/components/studio/BrowserMediaProcessor.tsx`, `src/components/studio/GenerativeUiRenderer.tsx`, `src/components/studio/InfiniteCanvasBoard.tsx`
- SEO, Server Routes & Render Packaging: `src/utils/seoManager.ts`, `public/og-image.jpg`, `public/favicon.svg`, `public/robots.txt`, `public/sitemap.xml`, `index.html`, `vite.config.ts`, `server.ts`, `render.yaml`, `.env.example`

### Verification Summary
1. **Legal, Tax & Consent Enforcement**: Added standalone `/privacy`, `/terms`, `/cookies`, `/gdpr`, `/dpa`, `/contact`, `/thank-you`, and `/404` routes; explicit **"No, Reject Optional"** cookie option; opt-in gating before any analytics or GA4 script loads; `incl. 18% GST / regional VAT` pricing; 14-day cancellation rights; and verified Bengaluru registration details.
2. **Accessibility & Forms**: Added skip-to-main-content links, keyboard validation (`noValidate`, `aria-invalid`, `role="alert"`), data privacy lines on all forms, light/dark contrast updates, sticky mobile CTA (`> 420px`), and fallback/label markup on studio media.
3. **Production Build & Automated Checks**: Confirmed clean execution of `npm run build` (generating `dist/`, `dist/server.cjs`, `dist/robots.txt`, `dist/sitemap.xml`, `dist/og-image.jpg`, `dist/favicon.svg`, and `dist/sw.js`), `npm test` (**25 passed files / 139 passed tests**), `tsc --noEmit` linting, and applet compilation.


