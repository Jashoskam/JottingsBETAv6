# Jottings production readiness — 2026-12-28

## Scope and status

This pass hardens the supplied JottingsBETAv6-main source tree. It is **not a production certification**: this directory has no Git metadata, no installed dependencies, and no configured live services available to verify. Network resolution to registry.npmjs.org was blocked in the execution environment. No deployment, database migration, credential change, or paid infrastructure purchase was performed.

## Changes delivered

- Hosted arbitrary code execution: dedicated, authenticated HTTPS sandbox worker required; no local-process fallback. Explicit unsupported-language errors, bounded remote response, integer exit-code validation, four-job concurrency cap. Hosted terminal uses batch mode with pre-supplied stdin. The frontend no longer interprets an incomplete stream as success.
- Desktop vault: IPC validates trusted main frame and selected vault, filesystem helpers reject traversal and pre-existing symbolic links, static server denies private CJS files and path escapes, external navigation is restricted.
- External AI / media proxy: DNS-resolved public IPv4 address pinned to the actual HTTP socket; private targets blocked; redirects revalidated or denied; responses bounded; non-streaming model responses cannot serve active HTML. IPv6-only upstreams are intentionally unsupported by these proxy endpoints.
- Secrets: privileged Supabase keys rejected from publishable endpoint and Vite browser configuration; authentication request timeout added.
- Storage: all eight file-based server store modules share a configurable state root. Selected high-risk writes are atomic and owner-only. Existing local data path remains unchanged unless JOTTINGS_STATE_DIR is configured.
- Deploy: separate private build/server.cjs bundle; frozen Bun lockfile install; non-root Node runtime; startup error handling, health check, shutdown signals, JSON API 404/400/413 handling, and CI build + smoke test. No Git push was performed.
- Hosted JottingLabs local Python telemetry, local CLI execution and server loopback provider execution are blocked; use actual local tooling instead. AI status reports configuration rather than unverified connectivity.

## Verification performed

| Check | Result |
| --- | --- |
| Node syntax checks of changed executable files | Passed |
| npm run check:production | 8/8 tests passed |
| npm install | Blocked by DNS/network restrictions (ENOTFOUND registry.npmjs.org) |
| npm run lint | Not runnable: tsc missing |
| npm test | Not runnable: vitest missing |
| npm run build | Not runnable: vite missing |
| Docker / deployment smoke test | Not run |
| Supabase, Gemini, Resend, remote worker, Electron integration | Not verified |

## Release checklist (blocking)

1. On an internet-enabled development machine, use Node 22 (latest supported patch) and Bun 1.3.10:
   ```sh
   bun install --frozen-lockfile
   npm run verify
   ```
   Resolve any frozen-lockfile compatibility issues using the actual installed Bun version; the lockfile could not be validated here. Run the CI workflow and its deployed smoke checks.
2. Configure real Supabase project URL, publishable/anon key and server-only service-role key; apply and verify the SQL schema on staging first. Exercise signup, login, recovery, workspace sharing, permission boundaries, account deletion, data export and backups.
3. Configure a durable, writable filesystem at JOTTINGS_STATE_DIR (/app/state in the container). Migrate existing .jottinglabs-* directories before pointing a deployment at the new root. Free Render instance storage is ephemeral; persistent disk or migration to a database is necessary. Keep a single web instance until the file stores are replaced by a transactional database/shared service.
4. If enabling code execution, supply an independently isolated worker which supports POST /execute, accepts the defined bearer token, returns stdout, stderr and integer exitCode, and enforces CPU, memory, output, process count, filesystem and network isolation. The web server validates the contract, not the worker's isolation. Otherwise leave the worker unset and code execution will remain unavailable.
5. Configure stable ADMIN_SESSION_SECRET and CANVAS_EMBED_SECRET, actual APP_URL/ALLOWED_ORIGINS, provider and email credentials. Do not expose any secret as VITE_ or NEXT_PUBLIC_.
6. Audit the remaining Studio developer-only MCP/tool/adapter/webhook outbound paths and project isolation before granting developer capabilities beyond a trusted team. Studio currently shares file-backed data among authorized developers; full tenant isolation remains unverified. Public proxies hardened here do not cover every separate integration transport.
7. Run browser and desktop integration tests, including OCR/AI features where applicable, note editing, offline sync, conflicts, OAuth, vault IPC, installers, signing/notarization, public document sharing and runtime failures. Existing local vault symlinks are deliberately rejected; filesystem races require further adversarial testing.
8. Conduct load, accessibility and security testing; add external uptime/error monitoring, backups and restore drills, distributed rate limits and resource/cost quotas before broad public launch.

## Decisions

Production safety takes precedence over executing arbitrary code in the web server or treating mocked results as real. No isolated worker or durable disk was provisioned. The current deployment plan was preserved to avoid incurring costs; it must be upgraded or the state architecture changed before using it as a durable production deployment.

## Phase 2 — database authorization, network and data integrity

Completed source hardening (not deployed):

- Standalone migration `supabase/migrations/202612280001_workspace_authorization.sql` and the base schema now validate real workspace ownership, active memberships, canonical account identity, target workspace access, and ownership immutability. Collaborators cannot transfer another owner's documents or alter their sharing settings. Raw public-note table enumeration is replaced by expiry-checked backend links (service role required). The owner-specific account and tree queries use canonical ownership.
- Real PostgreSQL CI regression coverage exercises malicious membership insertion, a historically forged membership, authorized editing, ownership takeover, raw published-document access and cross-workspace CAS. Fixture uses a disposable PostgreSQL database with auth/storage compatibility functions; a real Supabase staging test is still mandatory. The PostgreSQL job and SQL migration have not executed locally (no psql or permitted Docker socket).
- Shared outbound transport `src/server/publicHttp.ts` centralizes DNS pinning, private address rejection, redirect policy, HTTPS defaults, timeouts and response size limits for media, external AI APIs, Canvas webhooks and HTTP MCP. Proxy requests support standard public ports and public IPv4 only. Server API keys stay restricted to their official provider origins. User-supplied credentials are still allowed on user-chosen approved endpoints.
- Hosted Studio and CMS management are restricted to one explicitly designated developer account with `STUDIO_OWNER_USER_ID`, because their existing local stores are shared. This is not multi-tenant Studio. Public CMS catalog no longer leaks masked key details or draft titles through SSE labels.
- Workspace sync tokens default to read-only when scopes are omitted, invalid scopes are rejected, revoked tokens disconnect associated WebSocket/SSE clients, and live streams/message payloads have caps. Existing write integrations must explicitly request read/write scopes.
- Jotting revision CAS failures no longer fall back to blind overwrites; incomplete conflicts remain unsynced. Legacy deployments without the RPC still use the older fallback, which requires staging validation. Batch sync conflict handling remains a separate review item.
- Full account erasure is not certified: SQL error results and auth deletion are now checked before declaring the login/account deleted; failed operations return errors rather than false success. File/object storage, file-backed integration data, backup retention, and active harness token/account lifecycle still require coordinated erasure testing. Export no longer silently ignores database errors; full pagination and coverage require work.
- Startup checks core persisted JSON and writability to avoid reseeding a corrupt store. Added a private offline state backup/verification utility. It is not a Supabase database backup or disaster recovery implementation.
- Added `npm run preflight:production`: checks runtime, public/private credentials, stable secrets, configured app URL and state root; prints no credential material. It identified eight unmet required local configuration checks. It intentionally does not claim connectivity or verify persistence of mounted storage.
- Dependency-free checks now pass **16/16**. Full TypeScript/Vitest/Vite checks and installed app verification remain unavailable; no dependencies or live credentials are installed. Docker access was denied.

### Operator handoff

Run these on a machine with internet access, from the project root:

```sh
bun install --frozen-lockfile
npm run verify
npm run preflight:production
```

Apply the migration to a disposable/staging Supabase project first, after backing up the database; verify expected workspace creation/sync order, invite acceptance, collaborator edits, and the backend share endpoints. The permission changes may reject previously accepted but unauthorized writes or older clients that sync child documents before their parent workspace exists. Never apply the migration blind to live user data.

For offline server state backups (stop the app first), create a private backup directory outside the state root:

```sh
node scripts/backup-state.mjs backup /path/to/state /path/to/new-backup
node scripts/backup-state.mjs verify /path/to/new-backup
```

The backup contains sensitive user and integration data. Restrict access and encrypt separately. Also use your database provider's backup/restore process; this script covers file-backed state only. Restore only onto a stopped server after verifying the manifest; preserve the old state until the new instance is validated.

Remaining production launch gates: install/CI/build; staging database migration; real provider and auth credentials; persistent volume or transactional store migration; actual isolated runner; browser/desktop, load and recovery testing. No hosted service or live database has been changed.

## Phase 3 — Free device-only storage, Redis, and query efficiency

### Implemented in source
- Free accounts have zero cloud content allocation. The authoritative entitlement is the protected Supabase profile plan, not the browser's preferred plan or app-state row. Browser sync, storage uploads, versions, mindmaps, comments, realtime subscriptions, public publishing, external Canvas keys and workspace.sync access are gated. Anonymous readers can still view a paid author's active public links. Existing verified operator email grants can provision a paid profile through the server service-role client.
- SQL migration `supabase/migrations/202612280002_paid_cloud_storage.sql`: restrictive paid-only RLS on content tables and the private file bucket; protects the SECURITY DEFINER jotting CAS RPC; adds owner/time indexes and a service-role-only paid usage aggregate RPC. The prior migration must be applied first. Existing free/downgraded rows are **retained for authorized export**, not automatically destroyed. Apply after a verified backup and test paid/free storage, file uploads, downgrades, direct REST and RPC access, and collaboration in staging.
- Guest mode requires no account database. Signed-in free accounts still require Supabase Auth plus minimal identity/plan/legal consent records; they do not receive workspace-content storage. AI/code operations can still send opted-in inputs to the configured service for transient processing; provider retention is separate. Aggregate anonymous request metrics and short-lived hashed rate-limit counters are not a personal cloud vault.
- Local device/browser vaults use IndexedDB plus the existing localStorage mirror/desktop folder; a per-owner IndexedDB archive is committed before clearing or switching the active mirror. No vault content is uploaded by this archive. Browser-profile access is not equivalent to encryption, and browser data clearing/device loss can erase local records. Test sign-out, same-user reopen, multiple users, large local vaults, guest mode, and account deletion before launch.
- Redis REST support with atomic Lua increment+TTL for the 13 existing endpoint limiters plus a 300/minute IP-wide API budget, 20/minute verified account AI budget and 15/minute code budget. Existing endpoint/IP caps also apply. These are initial operational limits, not load-tested. Redis keys are hashed by namespace+identity. Redis failure when configured rejects rate-limited requests (503); an unconfigured process uses local memory and emits a warning in production, but production preflight fails. Do not scale multiple replicas without Redis configured.
- Paid usage summary: one protected entitlement query and one aggregate database RPC (instead of seven parallel data queries transferring note bodies, files and snapshots). Redis caches the paid aggregate and bounded event metadata for 30 seconds; in-flight requests for the same cache key coalesce. No note bodies, blobs or access tokens are saved to Redis. The aggregate estimates stored row/object bytes; it does not enforce a transactional hard storage quota. Recent usage counts are calculated over the month, not from just the 100 latest events. Comments are reconciled in batches of 100 rather than one request per comment. Concurrent auth verification is deduplicated; live feed owner checks are batched. WebSocket limits are per connection and periodic entitlement rechecks close downgraded streams.
- Redis REST variables in `.env.example` and `render.yaml`: `REDIS_REST_URL` and `REDIS_REST_TOKEN` (server-only HTTPS Upstash-compatible endpoint/token; never VITE-prefixed). No credentials are committed. Configure these in the hosting environment; free tiers have provider-specific quotas and need load/cost monitoring. Paid server files still need durable state and single-writer deployment or eventual transactional migration.

### Verification
- `npm run check:production`: 20/20 dependency-free tests passed, including Redis REST command validation, atomic counter command shape and concurrent cache-miss coalescing. Executable TS syntax checks passed. Additional real Redis CI and PostgreSQL paid/free RLS test jobs are included, not executed locally.
- Full TypeScript/Vite/Vitest/browser verification is pending: dependencies and TypeScript compiler are unavailable here. Redis credentials and PostgreSQL are unavailable here; no live service or database was modified.
- Required before deployment: configure Redis, run `bun install --frozen-lockfile`, `npm run verify`, `npm run preflight:production`, apply migrations in staging after backup, then test actual auth/paid/free storage and device-vault recovery. Do not treat the checked-in configuration as a connected Redis service.

### Phase 3 decision update — Redis optional
For the initial single-process deployment, use built-in in-memory rate limits; Redis is not a launch prerequisite. The optional integration remains available for later multi-instance scaling. Preflight now warns rather than fails when Redis is absent; the default Render blueprint no longer asks for Redis credentials. Rate counters and cache state reset on process restart. This supersedes the previous Redis configuration requirement.

## Phase 4 — Source audit / correction priorities (not a release certification)

Redis is optional for the initial single-instance launch. The following issues are more important than adding infrastructure:

| Priority | Finding | Evidence | Correction / acceptance test |
| --- | --- | --- | --- |
| P0 | Packaged desktop browser storage uses an ephemeral localhost origin. A new port on restart can make localStorage and IndexedDB from a previous launch inaccessible. | `electron/main.cjs`: embedded static server calls `listen(0)`, then loads that origin. | Stable trusted app origin or durable native account-scoped store, with migration of old browser origins. Save a Free vault, quit, relaunch, reopen and compare hashes. |
| P0 | Bulk and fallback cloud document writes can bypass revision CAS; manual sync can race parent workspace creation with document writes. | `src/lib/supabase.ts`: `saveUserNotebooksBatch`, `saveUserNotebook`; `src/App.tsx`: manual sync Promise.all. | Transactional batch CAS, per-document conflicts, explicit parent-first ordering and retries. Test two devices editing the same block and offline reconnections. |
| P0 | Durable local snapshot writes are fire-and-forget; IndexedDB transaction errors are not propagated, while the localStorage fallback can strip large data and report success. Archive/restore only mirrors localStorage. | `src/utils/dataIntegrity.ts`: `saveVaultSnapshotToIndexedDB`; `src/utils/offlineStorage.ts`: mirror and archive functions. | Await durable commits; preserve full images/attachments; display failed-save state; test quota exhaustion, crash, shutdown and account switching. |
| P0 | Free/paid RLS migration and ownership policies have not been exercised against real Supabase; limits shown for Pro/Team are not hard server-side limits. | `supabase/migrations/202612280001_workspace_authorization.sql`, `202612280002_paid_cloud_storage.sql`, `src/App.tsx`: UI storage cap checks. | Stage migrations and enforce transactional quota reservations on every upload/write, including the combined storage budget. Test direct authenticated REST and RPC calls, downgraded accounts and parallel uploads. |
| P0 | Render blueprint uses ephemeral storage for persistent JSON stores. Restart/redeploy may lose paid workspaces published through the harness, API keys, CMS/Studio and admin metadata. | `render.yaml`; `src/server/stateDirectory.ts` and file-backed stores. | Persist enabled hosted features in a durable store with backup/restore; alternatively disable file-backed cloud services for the initial low-cost release. |
| P0 | Packaged desktop only serves static SPA assets, while client API requests use relative /api paths. A missing endpoint falls back to index.html, including API calls. | `electron/main.cjs`, `electron-builder.yml`, `src/lib/supabase.ts`. | Separate a trusted remote API origin from the local shell, return explicit unavailable errors offline, configure secure OAuth callback and test packaged auth/AI/cloud separately. |
| P1 | No automated subscription checkout or payment webhook was found; upgrades require operator-granted entitlement. Team fallback can store Pro while reporting Team. | `server.ts`: PATCH /api/profile; plan buttons in App and SaaS dashboard. | Use verified subscription lifecycle or label paid tier invitation-only. Remove synthetic Team fallback; test payment/downgrade/cancellation once billing is implemented. |
| P1 | Hosted AI/code use request rate limits but not an enforceable daily/monthly compute budget; free authenticated clients can call the configured provider. | `server.ts`: /api/ai/assist, /api/code/execute and rate limit setup. | Limit provider tokens, cost, concurrency and request payloads; free local/BYOK AI or tightly budgeted trials; global emergency cutoff. |
| P1 | Cloud reconciliation and account export make unpaginated reads; a capped response may omit rows, advance a cursor prematurely, or produce incomplete export. | `src/lib/supabase.ts`: notebook fetch/reconciliation; `server.ts`: /api/legal/export-data. | Stable cursor pagination, bounded delta batches, totals/chunked exports; test with a dataset exceeding backend page size. |
| P1 | Account deletion issues parallel non-atomic table deletions and does not remove all file objects, live integrations or retained backups. | `server.ts`: DELETE /api/legal/account returns erasureComplete:false. | Idempotent deletion workflow, disable login/tokens first, track object and integration cleanup, expose accurate status. |
| P1 | Browser PWA excludes the app shell and JS bundles from precache; offline cold startup of the web app is not guaranteed. | `vite.config.ts`: globPatterns and navigateFallback:null. | Offline shell/update strategy with user vaults excluded from shared caches; airplane-mode cold-launch test. |
| P1 | No full build/browser/desktop test result is available; type checker and dependencies are missing locally. Electron packaging scripts also rely on tools not pinned in package.json. | `package.json`, CI workflow. | Reproducible locked install, CI build + SQL + desktop smoke test, and a signed release. |
| P2 | Large modules couple UI, persistence and deployment; server diagnostics and public health deep probe need stricter response redaction/readiness control. | App.tsx, server.ts, supabase.ts; GET /api/health. | Split boundaries incrementally after regression tests; rate-limit detailed readiness checks and expose only minimal public health. |

Observed locally: 20/20 dependency-free tests passed; full typecheck fails to start because tsc is missing, not because a TypeScript error was confirmed. Preflight reports eight missing required local configuration checks (Redis now a warning). No live migration, billing, deployment, installed desktop session or browser scenario was exercised. Actual user data must not be deleted or moved before backup and staging recovery tests.

## Phase 5 — Launch-candidate hardening and re-audit (28 December 2026)

**Status: source hardening implemented; release certification remains blocked.** No live Supabase migration, hosted deployment, installed app, account deletion, billing activation, or user-data migration was performed.

### Corrections in this pass
- **Device-first durability:** await IndexedDB transaction completion; never discard large blocks or truncate a mirror to recent documents to make an apparent successful save. Preserve owner-scoped snapshots, draft journals, revisions and local auxiliary collections, including attachments, comments, versions, mindmaps and pending offline operations. Device-vault save errors reach the UI; account switches await the local commits and refuse unsafe switches. Free/guest workspaces do not acquire cloud content storage. Signed-in accounts still use minimal auth/profile/consent rows.
- **Cloud write integrity:** migrations `202612280003_strict_document_cas.sql` and `202612280004_cloud_quota_ledger.sql` require exact expected revisions on insert/update and guarded permanent deletion. Batch writes use a maximum of 20 rows per RPC; direct client INSERT/UPDATE/DELETE on jottings is revoked. Conflicts retain local edits instead of blindly overwriting the other device. Workspace creation precedes document reconciliation. Paginated owner queries use stable IDs and cursors do not advance from locally attempted writes. Pending queue entries no longer expire after six failed attempts; retry backoff and active-owner checks prevent cross-account replay.
- **Cloud capacity:** transactional logical-content ledger limits Pro to 15 MiB, Team to 30 MiB, Developer to a maximum 500 MiB, all non-developer content to 300 MiB collectively, and all tracked content to 500 MiB. Includes metadata, note/version rows, Studio data and object sizes reported in Storage metadata; deletes release logical capacity. This is **not** the provider's physical disk/egress quota or a billing guarantee. Existing over-limit content may shrink; no historical content is erased during migration. Test concurrent requests, real Storage metadata timing, ownership, and rollback in staging; database system overhead and other buckets require separate monitoring.
- **Desktop:** stable secure `jottings://app` origin, restrictive static routing, no HTML fallback for API errors, and explicitly configured HTTPS hosted API forwarding. Existing origin data is not copied or deleted: users with legacy desktop vaults must export/restore before switching to the new installer. Packaged Google OAuth is disabled until an actual desktop callback flow is configured; email/guest and packaged API/WS flows need real verification. The desktop build may intentionally omit the remote origin for a local-only installer.
- **Offline web:** precache hashed JS/CSS/fonts/app shell, no API/SDK/auth-callback fallback, do not force a service-worker update while the editor is open. Verify cold startup, lazy bundles, large assets and updates against actual generated production bundle.
- **Low-cost hosting:** default free Render mode refuses file-backed hosted publishing, CMS, Studio, Canvas, admin, and workspace harness endpoints; a verified persistent volume plus explicit `JOTTINGS_DURABLE_STATE=true` is required to enable them. Core Supabase-backed paid sync remains available when configured. No Redis requirement on one process.
- **Abuse prevention:** configurable admission budgets (300 AI and 200 hosted executions per UTC day per process by default; 4 AI and 3 execution leases at once), account daily limits (50 AI / 40 execution), request size restrictions, capped Gemini text output, and existing IP/account limits. Counts reset on restart; this is an initial request/compute throttle, not distributed financial spend accounting or a provider billing cap. Configure provider-side cost limits and test cancellation/load before opening public access.
- **Account lifecycle:** paginated export refuses incomplete queries; consent writes only profile and bounded audit metadata instead of duplicating into a free cloud app-state row. New `202612280005_account_erasure.sql` freezes entitlement, enumerates storage paths for deletion using the Storage API, deletes scoped database rows transactionally, and leaves Auth removal until the end. Partial erasure is reported honestly; external integrations, backups, shared data, and device/browser vaults require separate handling. Billing remains operator/invite-only; no payment checkout or webhook exists.

### Verification results from this environment
- `npm run check:production`: 23/23 dependency-free tests passed (previously 20), including budget admission, desktop origin and static routing. Executable TypeScript and desktop JavaScript syntax checks passed.
- Added disposable PostgreSQL regression fixtures for strict CAS, stale/future revisions, direct mutation denial, quota accounting, object limits, deletion and account-erasure retries; added Vitest durable-commit tests and owner queue test. These are **not executed here**.
- `npm run verify` stops at `tsc: command not found`. No dependency install, bundled build, browser E2E or packaged Electron smoke run occurred. This is a hard release blocker, not evidence of a passing full suite.
- `npm run preflight:production` fails five local required configuration checks: production runtime mode, Supabase URL, publishable key, server secret and production app URL. Redis is optional; admin/Canvas secrets and durable volume are conditional on enabling those services. No credentials printed or sent.
- Project folder is a source snapshot without accessible Git metadata; no commit/push/release was made.

### Release gates (must be evidenced before production)
1. On a configured development host, `bun install --frozen-lockfile`, `npm run verify`, then execute the disposable database CI job. Fix any type/build/SQL regression before rollout.
2. Back up cloud records and local vaults, then stage migrations **001 through 005 in order** on a disposable Supabase project. Test isolation, exact CAS, two-device concurrent edits/reconnect, object quota timing, deletion retry and rollback. No live migration before these pass.
3. Exercise sign-in/sign-out, multiple browser tabs, storage exhaustion, recovery of large images and auxiliary collections, free/paid downgrade, failed sync and explicit conflict resolution. Conflict detection is implemented; a dedicated choose/merge conflict-resolution UI and cross-tab writer coordination are still outstanding.
4. Package and sign desktop with pinned/tested Electron toolchain; validate old-origin export/import and desktop OAuth or keep that option disabled. Test a restart and offline cold launch with a realistic vault. Existing packaging tool installation still needs a locked Electron dependency set.
5. Configure real auth/provider credentials, usage alerts, budget controls and backups; keep ephemeral hosted features off unless durable storage is proven. Run load, security, accessibility and recovery tests. Use a canary rollout and documented rollback procedure. Enable billing only after implementing and validating the selected payment provider's webhook/subscription lifecycle.

### Phase 5 verification update — supersedes earlier build and invite-only notes

- Local TypeScript checking, 147 Vitest tests, 24 Node runtime tests, and the Vite/server production build passed. Bun 1.5.0 installed the frozen lockfile in an isolated directory. The local build used npm-installed packages. CI and Docker now use the compatible Bun version. The build emitted bundle-size and CommonJS import.meta warnings.
- A local PGlite fixture applied all six migrations and passed strict CAS, quota, account-erasure, and billing lifecycle SQL tests. This fixture skipped pgcrypto extension creation. Generated search columns caused a realtime replica identity error. The two affected tables now use their primary key as replica identity. Verify realtime delete payloads in Supabase. Native PostgreSQL failed to initialize because this environment denied shared memory. The 12-client race script is wired into CI, awaiting execution.
- Simulated IndexedDB restored a 6 MB note and 6 MB attachment after switching between owners with a 100 KB mirror limit. The production server returned 200 for 240 local liveness requests with 12 concurrent clients (p95 about 7.2 ms). Unauthenticated export, AI, checkout, webhook and source-download checks returned 401. These checks do not establish capacity for authenticated workloads or constitute an independent security audit.
- Packaged a temporary macOS arm64 Electron 45.8.2 app and inspected its archive. Desktop and Chrome could not launch successfully here. Chrome Headless Shell reported a macOS Mach bootstrap denial. CI includes browser and packaged desktop restart tests. Signing, notarization and deployment remain pending.
- Note conflict review offers both previews, separate JSON downloads and explicit version selection. The choice is resubmitted against the reviewed server revision. Manual block-by-block merging and multi-tab coordination remain open.
- Optional Razorpay integration uses merchant-provided monthly INR plans, 12 cycles, hosted checkout, subscription verification, signed raw webhooks, and cycle-end cancellation. Configure the five RAZORPAY variables in .env.example via the deployment secret manager, apply migration 006, and subscribe the HTTPS /api/billing/webhook endpoint to subscription lifecycle events. Validate test-mode checkout, renewals, cancellation and failed payments before enabling live keys. Configure the plans to match displayed prices. Uncertain checkout creation and repeat subscriptions after termination currently require operator reconciliation. No charges or provider calls were made during verification.
- Live Supabase staging and deployment require connected environments. No production database, merchant account, release channel or cloud service was modified.
