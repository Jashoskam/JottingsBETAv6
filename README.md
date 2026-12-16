# Jotting Workspace — Local Setup & Execution Guide

A fast, block-based engineering notebook & markdown workspace with KaTeX math, live code execution, interactive mind maps, document-pinned collapsible notepads, local folder vaults, real-time Supabase persistence, and clean read-only sharing links.

## Prerequisites

- **Node.js** `>= 20` (includes `npm`)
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

(`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are pre-configured in `.env.example`. Add `GEMINI_API_KEY` in `.env` if you want AI generation features enabled.)

## 3. Apply Non-Destructive Supabase SQL Migration

Open your **Supabase Dashboard -> SQL Editor** and run the contents of `supabase_schema.sql`:

- Uses `CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, and `ON CONFLICT DO NOTHING`.
- Preserves all existing data cleanly while enabling:
  - `notepads`, `properties`, `is_public`, `share_slug`, and `updated_by` columns on `jottings`
  - Persistent `workspace_files` table + `jotting-files` Storage bucket
  - `supabase_realtime` publication for low-lag real-time document, file, and viewer sync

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

The included `Dockerfile` (using `node:20-bookworm-slim` with GCC/G++/Python 3 pre-installed) and `render.yaml` Blueprint deploy directly on Render:

1. **Supabase Setup (Run Once, Non-Destructive)**:
   - Open your **Supabase SQL Editor** and execute `supabase_schema.sql`.
   - In **Supabase -> Authentication -> URL Configuration**, add your Render URL (`https://<your-service>.onrender.com`) under **Site URL** and **Redirect URLs**.
2. **Render Web Service Configuration**:
   - Connect your Git repository on Render (**New -> Web Service** or **New -> Blueprint** using `render.yaml`).
   - Runtime: **Docker** (`Dockerfile` at repo root).
   - Health Check Path: `/api/health`.
   - Add Environment Variables in Render:
     - `NODE_ENV` = `production`
     - `VITE_SUPABASE_URL` = your Supabase Project URL
     - `VITE_SUPABASE_ANON_KEY` = your Supabase Anon/Publishable Key
     - `GEMINI_API_KEY` = your Gemini API Key *(optional, enables AI Copilot & generators)*
     - `APP_URL` = `https://<your-service>.onrender.com`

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


