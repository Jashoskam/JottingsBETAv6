# JottingLabs Universal Agentic Creative Workspace — Technical Documentation

## 1. Architecture Overview

JottingLabs transforms the workspace into an infinitely zoomable, collaborative, multi-application AI studio (`JottingLabsStudio`) built atop a unified TypeScript frontend/backend architecture:

- **Frontend Workspace (`src/components/JottingLabsStudio.tsx` & `src/components/studio/`)**
  - **Left Sidebar (`StudioLeftSidebar.tsx`)**: Collapsible/resizable project switcher, Private/Shared workspace filters, Recent projects, Workflow library, Brand kits, Assets, Agent activity, Connected apps, Settings, and Provider Accounts.
  - **Infinite Canvas (`InfiniteCanvasBoard.tsx`)**: Virtualized viewport rendering, pan/zoom, marquee multi-select, multi-drag, corner resize handles, grouping (`Cmd/Ctrl+G`), frames, SVG wire edges, alignment snap guides, minimap, context menu, undo/redo, search, fullscreen, embedded Three.js 3D viewer (`Artifact3dViewer.tsx`), and visual annotation overlays (`VisualAnnotationLayer.tsx`).
  - **AI Assistant (`StudioAssistantPanel.tsx`)**: Streaming Chat & live Agent Execution Feed, multimodal attachments & canvas screenshot capture, selected-node & visual-annotation context chips, DAG task cards, Approval Gate controls, Pause/Resume/Cancel, Retry/Revision actions, and schema-validated Generative UI (`GenerativeUiRenderer.tsx`).
- **Backend Orchestration (`src/server/`)**
  - **`providerLayer.ts`**: Universal provider abstraction supporting Gemini (`ai.interactions.create`), Ollama, Local OpenAI-compatible servers (MLX, llama.cpp, LM Studio), official `codex` & `claude` CLI subscription runtimes, and user-provided OpenAI/Anthropic API keys.
  - **`agentEngine.ts`**: Persistent dependency-aware DAG execution engine with topological parallel execution, failure propagation across dependent steps, bounded retries, per-step timeouts, pause/resume/cancel (`AbortController`), approval gates, and SSE event streaming.
  - **`toolRegistry.ts` & `appAdapters.ts`**: Unified capability registry across workspace tools, Local Bridge desktop runners, media pipelines, and remote HTTPS or local stdio MCP servers with `<untrusted_tool_output>` prompt-injection wrapping and immutable JSONL audit logging.
  - **`studioStore.ts` & `collabWsServer.ts`**: Persistent project/artifact/version/brand-kit/memory/workflow/comment store plus a WebSocket CRDT/presence server (`/ws/studio`).

---

## 2. Installation & Local Development

```bash
npm install
npm run dev
```

### Environment Variables
Configure in `.env` (never commit secrets):
- `GEMINI_API_KEY`: Server-side Gemini API key (optional; used by server AI routes & paid Gemini Image generation).
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`: Optional Supabase database & authentication.
- `PORT`: Server port (default `3000`).

---

## 3. Running the JottingLabs Local Bridge (Desktop App & OS Control)

Browser tabs cannot directly execute desktop software such as Blender, Photoshop, or local stdio MCP servers. JottingLabs provides a secure loopback companion daemon:

### Option A — Node/TypeScript Bridge Daemon
```bash
npm run bridge:start
```
This binds strictly to `http://127.0.0.1:43118`.

### Option B — Tauri v2 + Rust Companion App
Located in `desktop-bridge-tauri/` (`Cargo.toml`, `tauri.conf.json`, `src/main.rs`). Build with `cargo tauri build` inside `desktop-bridge-tauri/`.

### Pairing & Security Model
1. Every request with an `Origin` header is validated against an exact origin allowlist (`http://localhost:3000`, `http://127.0.0.1:3000`, `https://jottinglabs.onrender.com`). Arbitrary origins receive `HTTP 403 Forbidden`.
2. In the JottingLabs UI (`Connected apps` -> `Start Cryptographic Pairing`), initiate pairing to generate a 6-digit one-time code, verify it, and receive a scoped Bearer token stored in OS Keychain (`security` / `secret-tool` / `cmdkey`) with `0600` vault fallback.
3. Fine-grained capability toggles (`read`, `write`, `execute`, `network`, `app_control`) gate all file access, app launches, Blender commands, stdio MCP servers, and Computer-Use actions.

---

## 4. Native Application Adapters Setup

- **Blender (`adapters/blender/`)**: Install Blender 3.6+ on the Local Bridge host (`blender` on PATH or `/Applications/Blender.app`). Install `jottinglabs_blender_addon.py` in Blender Preferences -> Add-ons or let Local Bridge invoke `execute_scene.py` headlessly to generate real `.blend`, `.glb`, and PNG renders.
- **Figma (`adapters/figma/`)**: Load `adapters/figma/manifest.json` via Figma Desktop -> Plugins -> Development -> Import plugin from manifest.
- **Photoshop (`adapters/photoshop/`)**: Load `adapters/photoshop/manifest.json` via Adobe UXP Developer Tool (`batchPlay` automation).
- **Illustrator / After Effects / Premiere Pro / DaVinci Resolve (`adapters/creative/`)**: ExtendScript `.jsx` and Blackmagic Python scripts invoked via Local Bridge when native host applications are installed.

---

## 5. Subscription AI Providers (No Credential Scraping)

JottingLabs never scrapes browser cookies, private web endpoints, or provider passwords:
- **ChatGPT (Codex CLI)**: Connect via official OpenAI Codex CLI logged in on your local workstation (detected by Local Bridge or server runtime).
- **Claude (Claude Code CLI)**: Connect via official Anthropic Claude Code CLI authenticated on your workstation.
- **Local Models**: Run Ollama (`127.0.0.1:11434`), MLX server, or llama.cpp / LM Studio (`127.0.0.1:1234/v1`).
- **Official API Keys**: Optional OpenAI / Anthropic / ElevenLabs user keys remain in request headers without plaintext disk persistence.

---

## 6. Database Migration & Testing

Apply `supabase_schema.sql` (Sections 1–11) in your Supabase SQL Editor for cloud Postgres persistence + Row-Level Security (`studio_projects`, `studio_artifacts`, `studio_brand_kits`, `studio_memories`, `studio_agent_runs`, `studio_workflows`, `studio_comments`).

Run automated verification:
```bash
npm run lint
npm test
npm run build
```
