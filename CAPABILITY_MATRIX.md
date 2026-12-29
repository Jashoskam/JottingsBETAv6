# JottingLabs Capability Matrix (Honest & Verifiable)

Every integration in JottingLabs reports its real runtime status (`available`, `bridge_required`, `plugin_required`, `auth_required`, or `unavailable`) and never fabricates execution results.

## 1. AI Model Providers

| Provider | Auth / Transport | Capabilities | Current Container / Default Behavior |
| :--- | :--- | :--- | :--- |
| **Google Gemini** (`gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon`) | Server `GEMINI_API_KEY` via `@google/genai` `ai.interactions.create()` | Streaming, structured JSON schemas, multimodal images, cancellation | Active when `GEMINI_API_KEY` env var is set; reports missing key clearly otherwise |
| **ChatGPT Codex CLI** | Official `codex` CLI authenticated locally | Subscription-backed code/creative CLI execution | Requires `codex` installed locally (or via paired Local Bridge); reports unavailable if missing |
| **Claude Code CLI** | Official `claude` CLI authenticated locally | Subscription-backed CLI execution | Requires `claude` installed locally (or via paired Local Bridge); reports unavailable if missing |
| **Ollama** | Local loopback HTTP (`127.0.0.1:11434`) | Local model list, streaming chat, multimodal vision | Probed live; unavailable until local Ollama daemon runs |
| **Local OpenAI (MLX / llama.cpp / LM Studio)** | Local loopback OpenAI `/v1` (`127.0.0.1:1234/v1`) | Local quantized inference & streaming | Probed live; unavailable until local server runs |
| **OpenAI / Anthropic Official APIs** | User-supplied Bearer/`x-api-key` | Streaming, structured JSON, 429 rate-limit detection | Requires user API key supplied in session |

## 2. Application & Tool Adapters

| Application / Tool | Mechanism | What Works Immediately vs Requirements |
| :--- | :--- | :--- |
| **Workspace Docs / Code / SVG / HTML / Sheets / Slides** | Native JottingLabs backend & canvas | Immediately executable with full version history & Brand Kit validation |
| **Three.js 3D Preview (`Artifact3dViewer`)** | Client WebGL `GLTFLoader` + `RoomEnvironment` | Renders real `.glb`/`.gltf` meshes & procedural scene specs natively in browser |
| **FFmpeg Video Assembly (`media.ffmpeg_assemble`)** | Server / Bridge `ffmpeg` CLI | Real video assembly when `ffmpeg` binary is present (`/usr/bin/ffmpeg` verified on host) |
| **Gemini Image Generation (`media.generate_image`)** | Server `gemini-3.1-flash-lite-image` | Generates real PNG/WebP images after explicit user cost/credit confirmation |
| **ElevenLabs Voiceover** | User ElevenLabs API key | Generates real MP3 narration after explicit cost confirmation |
| **Blender** | `adapters/blender/execute_scene.py` & add-on | Generates `.blend`, `.glb`, `.png` via Local Bridge; fails honestly if Blender is not installed |
| **Figma** | `adapters/figma/manifest.json` + `code.ts` | Plugin creates real frames, styles, SVGs, exports inside Figma Desktop |
| **Adobe Photoshop** | `adapters/photoshop/manifest.json` + `index.js` | Real UXP v5 `batchPlay` layers/text/groups/resize when plugin is loaded |
| **Illustrator / After Effects / Premiere Pro / DaVinci Resolve** | `adapters/creative/*` ExtendScript & Python | Requires native desktop application + Local Bridge (`app_control`) |
| **Notion / Linear / Slack / GitHub / Google Drive / Vercel / Frame.io / Are.na** | Official OAuth / API tokens / HTTPS or stdio MCP | Connects via MCP Manager or scoped OAuth; never scrapes cookies |
| **Computer-Use Fallback** | `bridge/computerUse.ts` (`screencapture`, `osascript`, UIA, `wmctrl`) | Requires Local Bridge `app_control` toggle + OS accessibility/screen-recording consent |

## Production execution policy (hardening update)

- Hosted C/C++/Python/JavaScript execution is delegated to an authenticated HTTPS worker only; configure `CODE_RUNNER_SANDBOX_URL` and `CODE_RUNNER_SANDBOX_TOKEN`. Worker isolation must be independently verified.
- Hosted interactive terminal requests use batch execution with pre-supplied stdin, not live shell input. Unsupported languages return an explicit error.
- Local CLI and loopback inference are not run on the production web host; use the user's local runtime. Blender Python host telemetry is disabled in production.
- An API key marked configured is not a connectivity verification.

### Hosted workspace management
The current file-backed Studio and CMS consoles are single-owner in production. Configure the verified developer's Supabase UUID as `STUDIO_OWNER_USER_ID`; other developer accounts are denied. Public content delivery and ordinary authenticated note workspaces remain separate. Full multi-tenant Studio and CMS persistence require migration and isolation tests.

### Phase 3 (source implementation, live integration pending)
- Redis distributed endpoint/IP/account rate limiting: implemented via Redis REST, requires hosting secrets.
- Paid cloud storage/free device-only: protected entitlement and RLS migration; free guest mode remains account-free.
- Usage query aggregation, comment batch reconciliation, in-flight request deduplication: implemented.
- Device vault archival on account switch: implemented, browser integration verification pending.

**Phase 4 decision:** Redis is optional for a single web process. Use the default in-memory rate limiters and keep the database aggregation/batching work; distributed counters become relevant if/when multiple replicas are deployed. See the Phase 4 correction audit in PRODUCTION_READINESS.md for the prioritized local durability and cloud correctness gaps.
