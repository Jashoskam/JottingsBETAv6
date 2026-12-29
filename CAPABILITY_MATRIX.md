# JottingLabs execution audit

Reviewed 29 December 2026. A registered tool or a passing plan check does not prove an external application completed an action.

| Area | Evidence in this build | What remains |
| --- | --- | --- |
| [Local studio](docs/LOCAL_LABS.md) | Independent guest route, project import/export, SVGs, price calculator, explicit Ollama draft review, cut lists and real-time video recorder. | Browser playback, native script execution, device and live model tests pending. |
| Developer access | The production server disables Studio when durable state is off. Studio routes require a developer and the configured owner. | Separate tenant storage, permission tests and migration before general access. |
| Mac project board | Folder revisions, per-node hashes, dependency records, text wire execution and explicit edit imports. | Test native editor handoff on a Mac. No automatic two-way sync or remote deployment. |
| Canvas | Studio components include an infinite board, annotations, previews and artifact history. Local project tests exercise version restoration. | Device tests with large projects, concurrent edits and recovery. |
| Planning | 16 built-in plans resolve to registered tools. Validation rejects cycles, unknown tools, duplicate IDs and missing dependencies. | Prove each complete workflow against a real project. Generated text steps now receive bounded excerpts from direct generation parents in this run. Other tool types still need typed bindings and format checks. |
| Approval and recovery | Pending approvals require a boolean decision. Denials no longer count as success. Automatic retries are limited to read-only tasks. | Persistent job leases, verified cancellation in each adapter, cost reconciliation and explicit resume after interruptions. |
| AI and brand | Provider clients, memory retrieval and deterministic brand checks exist. | Validate model IDs, key availability, spend, response quality and brand accuracy with live providers. |
| Video | Media Lab can request a browser frame capture or clip export. It reports audio-track availability. The agent creates a timeline document. The former FFmpeg version probe has been removed. | Run fixture exports and verify duration, frames and audio in target browsers. Local studio implements sequential clips with captions and an audio bus. No server encoding, multi-track assembly or automatic Premiere/Resolve export is certified. |
| Blender | A browser preview is separate from execution. Blender requests need the local bridge. The simulated Python runner is removed. Legacy sync endpoints return unavailable until an application can acknowledge delivery. | Prove a real Blender run with a saved scene, mesh and rendered frame. |
| Connected apps | Adapter files exist in adapters/blender, adapters/creative, adapters/figma and adapters/photoshop. Hosted code cannot control a local machine by default. | Pair devices explicitly. Check per-app permissions, adapter versions and returned native files. Record a round trip before marking an app supported. |
| Website and tool creation | Artifact generation and preview are separate from compilation and deployment. | Add sandboxed build logs, project tests, preview isolation, dependency manifests, rollback and user-approved deployment. |

## First end-to-end benchmark

Start from a short product brief, brand colors and two owned video clips. Create a plan with dependencies and an estimated cost. Produce an editable landing page and a two-shot teaser. Change one color, rerun only the affected outputs, then revert. Show the original sources, each tool invocation, actual files, output checks, elapsed time and costs.

A pass requires the page to build in isolation and the teaser to play with the requested duration and audio. Deny one paid step and disconnect one app. Both failures must leave existing work intact and explain how to resume. Repeat on a second project and verify that no project data crosses the boundary.

## Build order

1. Isolate each owner's project records and artifacts. Add integration fixtures for two users and a disconnected provider.
2. Define typed inputs and outputs for every task. Verify byte length, format and project ownership before marking files complete.
3. Implement one real design round trip and one local video pipeline. Expose their permissions, previews, logs and recovery actions on the board.
4. Add isolated code preview, tests and version comparisons. Expand adapters only after their round-trip tests pass.
