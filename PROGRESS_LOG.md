# JottingLabs Engineering & Product Progress Log

> **Purpose:** Append-only chronicle for GitHub capturing how far **JottingLabs by UNISON** (`UNISON Technologies Private Limited`) has evolved—from an engineering Markdown notebook prototype to a hardened, multi-tenant SaaS workspace, agentic studio, and production-compliant web platform ready to launch on Render.

---

## Milestone 1 — Foundation: Engineering Block Editor & Mathematical Knowledge Workspace
- Built the core multi-panel workspace architecture (`src/App.tsx`, `LeftPanel.tsx`, `CenterPanel.tsx`, `RightPanel.tsx`, `DocumentTabBar.tsx`) for engineering students and technical teams.
- Implemented rich-text/Markdown bidirectional blocks (`ControlledContentEditable.tsx`, `clipboardParser.ts`), slash command menus (`SlashAutocompleteMenu.tsx`), `[[wikilink]]` parsing and autocomplete, transclusions, callouts, tables, collapsible pinned notepads (`WorkspaceNotepadLayer.tsx`), and document properties (`JottingPropertiesEditor.tsx`).
- Integrated STEM primitives directly inside notes:
  - KaTeX rendering (`KatexRenderer.tsx`), shorthand expansion, syntax repair (`latexRepair.ts`), and interactive math solving.
  - Mermaid flow/architecture diagrams (`MermaidAndFreehandDiagram.tsx`), Markmap hierarchical trees (`MarkmapView.tsx`), interactive mind maps (`InteractiveMindmap.tsx`), knowledge graph visualization (`FullPageGraphView.tsx`), spaced-repetition flashcards (`FlashcardsDeckPanel.tsx`), and specialized engineering widgets (`Cad3dViewportBlock.tsx`, `CircuitSimulatorBlock.tsx`).
  - Document export pipelines for print-ready PDF (`pdfExport.ts`), Microsoft Word (`docxExport.ts`), JSON/CSV, and Markdown archives.

## Milestone 2 — Native Code Execution & Self-Healing Runner Environment
- Added server-backed execution endpoints (`POST /api/code/execute`, WebSocket REPL) alongside `CCodeRunner.tsx`, `VsCodeTerminal.tsx`, and `CompilerDiagnosticHighlighter.tsx`.
- Configured Docker and container pre-checks (`Dockerfile`, `scripts/setup-runner-env.ts`, `scripts/ensure-gcc.sh`, `CODE_RUNNER_SETUP.md`) for GCC, G++, Python 3, Rust/Verilog/SQL flows.
- Solved real-world student coding pain points: EOF closure on empty `stdin`, dedicated interactive **STDIN** drawer tab, `-Wno-unused-result` tuning for `scanf` warnings, warning vs runtime-error badge separation, and configurable 1s–30s timeouts.
- Suppressing floating text formatting toolbars on terminal/code-output selections (`data-terminal-output="true"`).

## Milestone 3 — Local-First Ownership, Offline Resilience & Real-Time Collaboration
- Built bidirectional **Local Folder Vault** sync (`src/utils/localFolderVault.ts`, `LocalVaultModal.tsx`) reading/writing plain `.md` files with YAML frontmatter so users never suffer proprietary vendor lock-in.
- Added resilient offline queues, IndexedDB draft recovery, and automatic reconciliation (`offlineStorage.ts`, `OfflineBanner.tsx`, `LocalToCloudMigrationModal.tsx`).
- Integrated **Yjs CRDT** document merging (`yjsCollabEngine.ts`), live collaborator presence, document version snapshots (`VersionHistoryModal.tsx`), comment threads, and clean read-only sharing (`?view=...`, `PublicDocumentViewer.tsx`).

## Milestone 4 — Multi-Tenant SaaS Platform, Electron Desktop, Embed SDK & Headless CMS
- Evolved the workspace into a full SaaS platform (`supabase_schema.sql`, `SaasDashboardView.tsx`, `LoginPage.tsx`, `UserProfileModal.tsx`, `UserSettingsModal.tsx`) supporting Free (`₹0`), Pro (`₹799`), and Team (`₹1,599`) tiers with storage/quota accounting and RBAC organizations.
- Built the **Electron desktop shell** (`electron/main.cjs`, `electron-builder.yml`) and **PWA installation pipeline** (`vite.config.ts` `VitePWA`).
- Added the **Canvas & Widgets Embed SDK** (`src/server/canvasApiRoutes.ts`, `canvasWebhookEngine.ts`, `EmbedCanvasHost.tsx`, `ApiDocumentationModal.tsx`) and **Headless CMS API** (`cmsRoutes.ts`, `CmsConsoleModal.tsx`).
- Implemented the gated **Admin Operations Console** (`src/components/admin/`, `adminRoutes.ts`, `adminStore.ts`) with scrypt PIN step-up auth, diagnostics, and runtime feature flags (plus clean `LIVE_PUBLISHING_ENABLED` gating for planned Explore Live work).

## Milestone 5 — JottingLabs Agentic Infinite Canvas Studio & Native Desktop Bridge
- Built `JottingLabsStudio.tsx` and the modular `src/components/studio/` suite (`InfiniteCanvasBoard.tsx`, `StudioAssistantPanel.tsx`, `Artifact3dViewer.tsx`, `GenerativeUiRenderer.tsx`, `VisualAnnotationLayer.tsx`) bridged cleanly via `ParticleWaveTransition.tsx`.
- Built the **DAG Agent Orchestrator** (`src/server/agentEngine.ts`), **Universal AI Provider Layer** (`providerLayer.ts` for Gemini Interactions API, Codex CLI, Claude CLI, Ollama, local OpenAI servers, and user API keys), **Tool & MCP Registry** (`toolRegistry.ts`), and **Studio WebSocket Collaboration** (`collabWsServer.ts`).
- Delivered dual local companion options—Node loopback daemon (`bridge/localBridgeServer.ts`) and Tauri/Rust desktop companion (`desktop-bridge-tauri/`)—plus 10 real native adapter scripts/manifests (`adapters/` for Blender, Figma, Photoshop, Illustrator, After Effects, Premiere Pro, and DaVinci Resolve).

## Milestone 6 — Full-Stack Security Audit & Kernel Isolation
- Hardened the server execution sandbox (`src/server/processSandbox.ts`) with `unshare --net`, `prlimit`, and `setpriv` (`65534:65534`), per-run temp isolation, and recursive process-tree kills.
- Locked database plan/quota integrity (`supabase_schema.sql` triggers), strict origin-exact CORS (`server.ts`), Embed SDK origin serialization, DOMPurify HTML sanitization, recursive-descent math evaluation (`evaluateSafeMathExpression`), and npm `"overrides"` (0 audit advisories).
- Stripped all hardcoded developer/personal emails from source code in favor of server-verified `GET /api/auth/capabilities` and strict `403 JOTTINGLABS_OUT_OF_BOUNDS` boundaries across Studio APIs and WebSockets.
- Expanded automated test coverage to **25 test suites (139 passing tests)** covering sandbox isolation, security boundaries, CRDT sync, webhooks, PDF export, and parsing.

## Milestone 7 (2026-12-16) — Launch Compliance, UX Polish, SEO, Accessibility & Render Deployment Readiness
- **Dedicated Public Pages & Custom 404**: Added `/privacy`, `/terms`, `/cookies`, `/gdpr`, `/dpa`, `/contact`, `/thank-you`, `/login`, `/signup`, and a branded `/404` catch-all view wired into `src/App.tsx`.
- **Consent-First Analytics & "No" Cookie Choice**: Built `CookieConsentBanner.tsx` with explicit **"No, Reject Optional"** + granular **Settings** and `src/lib/analytics.ts` + `POST /api/analytics/event` strictly gated behind explicit opt-in consent.
- **Commercial & Registration Clarity**: Added `src/lib/companyInfo.ts` (`UNISON Technologies Private Limited`, CIN, GSTIN, physical Bengaluru address, contacts), `incl. 18% GST / regional VAT` pricing clarity, and 14-day cancellation rights across landing pricing, dashboard billing, legal docs, and the plan modal.
- **Forms, Reviews, Owned Assets & Accessibility**: Enforced keyboard-accessible validation & privacy notices on all forms, verified reviews and provable technical metrics on the landing page, sticky mobile CTA, replaced external Unsplash URLs with owned assets, and added `title`/`aria-label`/fallback markup on embeds and videos.
- **SEO & Render Verification**: Added `seoManager.ts`, `/public/og-image.jpg`, `/public/favicon.svg`, `/public/robots.txt`, `/public/sitemap.xml` (plus dynamic Express routes), updated `render.yaml`, and verified clean `npm run build` (`dist/` + `dist/server.cjs`), `npm test` (25 files / 139 tests passing), `compile_applet`, and `tsc --noEmit`.

---

*Log maintained for GitHub history tracking. Append new milestone entries chronologically above/below as features ship.*

### 28 December 2026 — Phase 5 launch-candidate hardening
Applied strict CAS batch/guarded deletion, transaction-backed local persistence and owner-scoped auxiliary data, quota ledger, retry-safe account erasure, paginated sync/export, bounded hosted compute, stable desktop origin and offline PWA shell. Free vault storage remains local; Redis remains optional. Dependency-free runtime suite: 23/23 passed. Full CI/build, SQL staging, browser and desktop testing are not verified; five preflight requirements missing in this environment. See PRODUCTION_READINESS.md for remaining release gates and intentional feature restrictions.

Phase 5 follow-up on 28 December 2026. TypeScript, 147 application tests, 24 runtime tests, production build and local PGlite CAS/quota/erasure/billing checks passed. Added conflict review, Razorpay integration, CI race and recovery jobs. Packaged an unsigned macOS arm64 candidate. Live staging, GUI recovery, merchant test-mode payment, signing and deployment remain unverified.
