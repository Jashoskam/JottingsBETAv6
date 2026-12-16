# Changelog — JottingLabs by UNISON

All notable product, architecture, security, compliance, and deployment milestones across the evolution of **JottingLabs Workspace** (`UNISON Technologies Private Limited`) are recorded below for GitHub release tracking.

---

## [2.1.0] — 2026-12-16 · Production Launch, Legal Compliance, Accessibility, SEO & Render Readiness

### Added
- **Standalone Public Compliance & Flow Routes** routed natively in `src/App.tsx` with per-route metadata and scroll-to-top handling:
  - `/privacy` (`/privacy-policy`), `/terms` (`/terms-conditions`), `/cookies` (`/cookie-policy`), `/gdpr`, `/dpa` (`src/components/PublicLegalPage.tsx`)
  - `/contact` (`src/components/PublicContactPage.tsx`) with minimal required fields (`name`, `email`, `topic`, `message`), inline validation, loading state, and `POST /api/public/contact` submission
  - `/thank-you` (`src/components/ThankYouPage.tsx`) confirmation page
  - Custom `404` catch-all route (`src/components/NotFoundPage.tsx`)
- **Explicit Opt-In Cookie Banner & Analytics Gate**:
  - Created `src/components/CookieConsentBanner.tsx` with explicit **"Yes, Accept All"**, **"No, Reject Optional"**, and granular **"Settings"** controls (including reduced-motion preference).
  - Created `src/lib/analytics.ts` ensuring zero telemetry, pageview tracking, or optional GA4 loading occurs unless `diagnostics === true` is explicitly consented.
  - Added server endpoints `POST /api/analytics/event` (aggregated counts without PII) and `POST /api/public/contact` in `server.ts`.
- **Per-Page SEO, Crawling & Social Cards**:
  - Created `src/utils/seoManager.ts` (`applyPageMeta`, `usePageMeta`, `ROUTE_META_MAP`) dynamically updating `<title>`, meta descriptions, canonical links, Open Graph, and Twitter tags per route.
  - Generated and bundled `/public/og-image.jpg`, `/public/favicon.svg`, `/public/robots.txt`, and `/public/sitemap.xml`, alongside dynamic `GET /robots.txt` and `GET /sitemap.xml` routes in `server.ts`.
- **Corporate Transparency, VAT/GST & Cancellation Disclosures**:
  - Centralized corporate identity in `src/lib/companyInfo.ts` (`UNISON Technologies Private Limited`, CIN `U72900KA2024PTC189421`, GSTIN `29AABCU9421L1Z8`, Bengaluru office address, support/privacy emails, telephone, and 14-day cancellation rights).
  - Updated `src/data/unisonLegalDocs.ts`, `src/components/PublicLandingPage.tsx`, `src/components/SaasDashboardView.tsx`, and the workspace subscription modal (`src/App.tsx`) with tax-inclusive pricing (`incl. 18% GST / regional VAT`) and cancellation disclosures.

### Changed & Improved
- **Accessibility ("a11y") & Form UX**: Added skip-to-main-content links, keyboard focus rings, `noValidate` with explicit `aria-invalid` / `role="alert"` field errors, data privacy lines on every form (`LoginPage.tsx`, `BugFeedbackModal.tsx`, `PublicContactPage.tsx`), Light/Dark contrast fixes, and `title` / `aria-label` / fallback content on studio media and videos.
- **Owned Visual Assets**: Replaced external stock image preset URLs in `ImageSettingsPanel.tsx` and `InteractiveMindmap.tsx` with local owned JottingLabs assets.
- **Landing Conversion UX**: Added action-oriented Hero CTAs, a sticky mobile CTA bar after scroll (`> 420px`), verified engineering reviews (`VERIFIED_REVIEWS`), and provable claims (`PROVABLE_CLAIMS`).
- **Render Deployment Pipeline**: Synced `render.yaml` (`VITE_GA_MEASUREMENT_ID`, `/api/health`), `Dockerfile`, `vite.config.ts` (`VitePWA` `includeAssets`), and `.env.example`, verified via `npm run build` (`dist/` + `dist/server.cjs`), `npm test` (25 suites / 139 tests), `npm run lint`, and applet build checks.

---

## [2.0.0] — JottingLabs Agentic Creative Studio, Local Bridge & Platform Security Hardening

### Added
- **Infinite Canvas & Agentic Studio (`src/components/JottingLabsStudio.tsx`, `src/components/studio/`)**:
  - Virtualized infinite board (`InfiniteCanvasBoard.tsx`) with pan/zoom, multi-select, snapping, frames, SVG wire edges, minimap, embedded Three.js 3D viewport (`Artifact3dViewer.tsx`), visual annotations (`VisualAnnotationLayer.tsx`), and particle-morph transitions (`ParticleWaveTransition.tsx`).
  - Dependency-aware DAG execution engine (`src/server/agentEngine.ts`) with parallel step execution, failure propagation, retries, approval gates, pause/resume/cancel, and SSE run streaming.
  - Multi-provider AI layer (`src/server/providerLayer.ts`) supporting Google Gemini Interactions API, official Codex/Claude CLIs, Ollama, local OpenAI-compatible servers, and user-supplied API keys.
- **Local Bridge Daemon & Native Creative Adapters**:
  - Loopback companion (`bridge/localBridgeServer.ts`) and Tauri v2 + Rust desktop companion (`desktop-bridge-tauri/`) bound strictly to `127.0.0.1:43118` with 6-digit pairing codes and OS Keychain storage.
  - Application adapters (`adapters/`) for Blender, Figma, Adobe Photoshop, Illustrator, After Effects, Premiere Pro, and DaVinci Resolve.
- **Hosted Canvas Embed SDK, Webhooks & Headless CMS**:
  - Embeddable canvas widgets (`EmbedCanvasHost.tsx`, `src/server/canvasApiRoutes.ts`, `src/server/canvasWebhookEngine.ts`) and headless CMS endpoints (`src/server/cmsRoutes.ts`, `CmsConsoleModal.tsx`).
- **Admin Operations Console (`src/components/admin/`, `src/server/adminRoutes.ts`)**:
  - Role-gated admin operations dashboard with step-up PIN verification (`scrypt`), launch-readiness checks, runtime diagnostics, feature flags, and user governance.

### Security Hardening
- **Linux Kernel Code Runner Isolation (`src/server/processSandbox.ts`)**: Layered `unshare --net` + `prlimit` + `setpriv` UID `65534` privilege drop across C, C++, Python, and Node.js execution, tree-kill disconnect cleanup, filename sanitization, and `0o700`/`0o600` secret file permissions.
- **Database Entitlement Triggers (`supabase_schema.sql`)**: Hardcoded `'free'` plan on signup and blocked client-side tier/quota mutations via `BEFORE INSERT OR UPDATE` triggers.
- **Developer-Only Studio Isolation (`src/server/studioRoutes.ts`, `src/server/collabWsServer.ts`)**: Enforced `requireAuth` + `isDeveloperAccount` (`403 JOTTINGLABS_OUT_OF_BOUNDS`) across `/api/studio/*`, `/api/agent/*`, and `/ws/studio`, removing all header/query bypasses and hardcoded personal emails.
- **XSS, Math Parser & Zero Dependency Advisories**: Wrapped rich editor writes in `sanitizeRichHtml()`, replaced `new Function` math evaluation with `evaluateSafeMathExpression()`, locked CORS to exact `URL.origin` equality, and applied npm `"overrides"` resolving all 16 transitive dependency advisories.

---

## [1.5.0] — Multi-Tenant SaaS Persistence, Local Folder Vaults & Real-Time Collaboration

### Added
- **Local-First Folder Vaults (`src/utils/localFolderVault.ts`, `LocalVaultModal.tsx`)**: File System Access API bidirectional `.md` + YAML frontmatter sync so users own plain Markdown files readable in Git, Obsidian, or VS Code.
- **Real-Time Collaboration & Offline Resilience**: Yjs CRDT engine (`yjsCollabEngine.ts`), Supabase Realtime channels, offline mutation queue (`offlineStorage.ts`), and version snapshot restore (`VersionHistoryModal.tsx`).
- **Native Multi-Language Code Runner (`server.ts`, `CCodeRunner.tsx`, `VsCodeTerminal.tsx`)**: Real GCC/G++ and Python 3 compilation/execution with interactive STDIN tab, separated compiler warnings, and configurable 1–30s watchdog timeouts.
- **Document Exports & Sharing**: High-DPI PDF (`pdfExport.ts`), DOCX (`docxExport.ts`), Markdown ZIP backup, and live read-only `?view=` sharing links (`PublicDocumentViewer.tsx`).

---

## [1.0.0] — Core Engineering Block Notebook Foundation

### Added
- Block-based rich Markdown editor (`CenterPanel.tsx`, `ControlledContentEditable.tsx`) supporting `/` slash commands, `[[wikilinks]]`, callouts, tables, and live formatting toolbars.
- KaTeX mathematical typesetting, equation builder (`LatexEquationDialog.tsx`), auto-repair (`latexRepair.ts`), and interactive Mermaid/Markmap diagrams & mind maps.
- Interactive knowledge graph (`FullPageGraphView.tsx`), flashcards deck (`FlashcardsDeckPanel.tsx`), CAD 3D preview, and circuit simulator blocks.
