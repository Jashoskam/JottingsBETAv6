# Jotting Workspace — Local Setup & Execution Guide

A fast, block-based engineering notebook & markdown workspace with KaTeX math, live code execution, interactive mind maps, document-pinned collapsible notepads, local folder vaults, real-time Supabase persistence, and clean read-only sharing links.

## Prerequisites

- **Node.js** `>= 22` (includes `npm`; matches `package.json` and `Dockerfile`)
- Optional for local code-block execution:
  - `python3` (for Python blocks)
  - `gcc` / `g++` (for C / C++ blocks)

## 1. Install Dependencies

```bash
npm install
```

## 2. Configure Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

(`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_ANON_KEY` connect Supabase; add `GEMINI_API_KEY` for AI features and optional `VITE_GA_MEASUREMENT_ID` for consent-gated GA4 analytics.)

## 3. Apply Non-Destructive Supabase SQL Migration

Open your **Supabase Dashboard -> SQL Editor** and run the contents of `supabase_schema.sql`:

- Uses `CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, and `ON CONFLICT DO NOTHING`.
- Preserves all existing data cleanly while enabling:
  - `notepads`, `properties`, `is_public`, `share_slug`, and `updated_by` columns on `jottings`
  - Persistent `workspace_files` table + `jotting-files` Storage bucket
  - `supabase_realtime` publication for low-lag real-time document, file, and viewer sync
  - Database-level plan/quota entitlement protection triggers

## 4. Run the Application

### Development Mode

```bash
npm run dev
```

### Production Build & Start

```bash
npm run build
npm start
```

The server starts on **`http://localhost:3000`**.

## Shareable Reading Mode Viewer Link

Click **Share** in the top tab bar of any open document to generate and copy a link such as:

```text
http://localhost:3000/?view=<share-slug-or-doc-id>
```

Opening that URL renders only the document in clean **Reading Mode** (no sidebars, no tabs, no editor toolbars) and receives live real-time updates from Supabase.

## Deploying to Render (Docker + Full Integration)

The included `Dockerfile` (using `node:22-bookworm-slim` with GCC/G++/Python 3 pre-installed) and `render.yaml` Blueprint deploy directly on Render:

1. **Supabase Setup (Run Once, Non-Destructive)**:
   - Open your **Supabase SQL Editor** and execute `supabase_schema.sql`.
   - In **Supabase -> Authentication -> URL Configuration**, add your Render URL (`https://<your-service>.onrender.com`) under **Site URL** and **Redirect URLs**.
2. **Render Web Service Configuration**:
   - Connect your Git repository on Render (**New -> Web Service** or **New -> Blueprint** using `render.yaml`).
   - Runtime: **Docker** (`Dockerfile` at repo root).
   - Health Check Path: `/api/health`.
   - Add Environment Variables in Render (`NODE_ENV=production`, `APP_URL`, `ALLOWED_ORIGINS`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, optional `VITE_GA_MEASUREMENT_ID`, plus admin/embed secrets documented in `render.yaml`).

---

## How Far JottingLabs Has Come (Project Evolution & Logs)

What began as a single-page Markdown + KaTeX engineering notepad has grown into a full-stack, security-hardened SaaS workspace, agentic creative studio, and desktop companion ecosystem operated by **UNISON Technologies Private Limited**:

1. **Core Engineering Notebook (v1.0)**: Rich block-based Markdown editor (`140` modular React components), KaTeX typesetting & solver, Mermaid/Markmap diagrams, knowledge graphs, CAD 3D & circuit blocks, flashcards, and PDF/DOCX exports.
2. **OS-Isolated Multi-Language Code Runner**: Server-backed GCC, G++, Python 3, Rust, Verilog, and SQL execution with interactive STDIN, compiler diagnostics, and Linux kernel sandboxing (`unshare --net`, `prlimit`, `setpriv`).
3. **Local-First Ownership & Real-Time Collaboration (v1.5)**: Bidirectional Local Folder Vaults (plain `.md` + YAML frontmatter), offline mutation queue, Yjs CRDT synchronization, version history, and `?view=` sharing links.
4. **SaaS Multi-Tenancy, Embeds & Headless CMS**: Supabase PostgreSQL + Row-Level Security, database entitlement triggers, Canvas Embed SDK + webhooks, Headless CMS REST/SSE APIs, Electron packaging, and PWA installability.
5. **JottingLabs Agentic Studio & Local Bridge (v2.0)**: Infinite zoomable canvas, dependency-aware DAG AI agent orchestrator, multi-provider AI layer (Gemini Interactions API, Codex/Claude CLIs, Ollama, LM Studio), Local Bridge (`bridge/` & Tauri Rust companion), and native adapters for Blender, Figma, Photoshop, Illustrator, After Effects, Premiere Pro, and DaVinci Resolve.
6. **Production Launch, Compliance & SEO Readiness (v2.1 — 2026-12-16)**:
   - Dedicated public routes: `/privacy`, `/terms`, `/cookies`, `/gdpr`, `/dpa`, `/contact`, `/thank-you`, `/login`, `/signup`, and custom `/404`.
   - Explicit opt-in cookie banner (**Yes, Accept All** / **No, Reject Optional** / **Settings**) with analytics gated until explicit consent.
   - Tax-inclusive pricing (`incl. 18% GST / regional VAT`), 14-day cancellation rights, verified Bengaluru corporate registration details, per-page SEO meta tags, Open Graph share card, `robots.txt`, and `sitemap.xml`.
   - Verified with **25 test suites (139 passing tests)**, full TypeScript checks (`tsc --noEmit`), and clean Render production builds (`dist/` + `dist/server.cjs`).

### Project Documentation & Log Index
- **[CHANGELOG.md](./CHANGELOG.md)** — Version-by-version release notes (`v1.0.0` to `v2.1.0`).
- **[PROGRESS_LOG.md](./PROGRESS_LOG.md)** — Append-only chronological journey of milestones built.
- **[DOCUMENTATION.md](./DOCUMENTATION.md)** — Full-stack technical architecture, APIs, adapters, and launch architecture.
- **[CAPABILITY_MATRIX.md](./CAPABILITY_MATRIX.md)** — Honest provider & application adapter verification matrix.
- **[CODE_RUNNER_SETUP.md](./CODE_RUNNER_SETUP.md)** — Compiler environment, STDIN, timeout, and diagnostic setup guide.
- **[walkthrough.md](./walkthrough.md)** — Deep-dive security hardening & launch verification walkthrough.

---

## Under Production (Hidden — Planned Development)

The following features are **intentionally hidden from both the website UI and live server routes** while still under development. Do not expose them to end users until the development checklist below is completed.

### 1. Live Publishing & Explore Live Community (`UNDER PRODUCTION`)
- **Current Status**: Hidden on website (`LIVE_PUBLISHING_ENABLED = false` in `src/utils/featureFlags.ts`) and disabled on the Express server (`LIVE_PUBLISHING_UNDER_PRODUCTION_ENABLED = false` in `server.ts`).
- **Hidden Surfaces**:
  - Landing page, navbar, and login page **Explore Live** CTAs & dropdown links (`PublicLandingPage.tsx`, `LandingNavbar.tsx`, `LoginPage.tsx`, `LoginShowcasePanel.tsx`).
  - Workspace top bar & profile modal **Post Workspace Live**, **Post a Jotting Live**, **Live Workspaces**, **Live Jottings**, and **Explore Live Community** (`DocumentTabBar.tsx`, `UserProfileModal.tsx`).
  - Public URL routes `?explore=live`, `?live-workspace=<slug>`, and `?live-jotting=<slug>` (`App.tsx`, `LivePublicViewer.tsx`).
  - Backend API routes `/api/live/publish-workspace`, `/api/live/publish-jotting`, `/api/live/feed`, `/api/live/workspace/:slug`, and `/api/live/jotting/:slug` (`server.ts`).
- **Remaining Development Checklist (Before Re-Enabling)**:
  - [ ] Persist live published workspaces and jottings in Supabase (replacing in-memory / local store snapshots) with RLS and abuse moderation.
  - [ ] Add real-time incremental sync + versioning for live workspaces and individual live jottings.
  - [ ] Complete pagination, search, spam reporting, and rate-limiting for the Explore Live Community directory.
  - [ ] Flip `LIVE_PUBLISHING_ENABLED = true` in `src/utils/featureFlags.ts` and `LIVE_PUBLISHING_UNDER_PRODUCTION_ENABLED = true` in `server.ts` once QA passes.



## Production deployment (hardening update)

- Use the checked-in Bun lockfile: `bun install --frozen-lockfile`, then `npm run verify`.
- `npm run build` creates a public `dist/` and a private `build/server.cjs`. `npm start` starts the compiled API.
- Hosted code execution requires a separate authenticated HTTPS sandbox worker. Without it, the service returns an explicit unavailable response. Unsupported languages are never simulated as successful runs.
- Configure `JOTTINGS_STATE_DIR` on a persistent writable disk before using server-managed profiles, CMS, Canvas, or Studio state with real users. The free Render filesystem is not durable. See **PRODUCTION_READINESS.md** for the release checklist.

### Phase 5 release candidate (staging first)
See [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) for the current test evidence and remaining launch gates. After the baseline schema, apply migrations in `supabase/migrations/` in chronological order (001–005) on staging before production. The new client intentionally will not downgrade to non-CAS note writes on an older database.

On free Render, keep `JOTTINGS_DURABLE_STATE=false` (default); file-backed hosted services return unavailable rather than losing persisted data on restart. Use a persistent filesystem only with a verified mount and backups. Redis is not required for one process.

Before packaging Electron, set `JOTTINGS_DESKTOP_API_ORIGIN` to the public HTTPS hosted API origin (or omit it for a local-only installer). The package scripts generate a public endpoint config, never a secret. The stable desktop storage origin is new: export any vault from the previous desktop app and verify it in the new app before uninstalling or clearing old browser data. Google OAuth on the packaged desktop is not available until its native callback flow is configured.

Paid plans are invite-only pending a real payment provider. Free workspace data stays on the device; guest mode does not need a server account.

**Updated release instructions.** Use Bun 1.5.0 and apply migrations 001–006 in order on staging. Optional Razorpay subscription setup and outstanding live validation are documented in the Phase 5 verification update in PRODUCTION_READINESS.md. The earlier invite-only statement applies when payment credentials are absent.
