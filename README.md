# Jottings

A local-first engineering notebook for keeping notes, equations, code and diagrams together. Start in a browser without an account. Use Markdown to move notes between your computer and phone.

[Try a workflow](#try-a-workflow) · [Setup](#run-locally) · [Studio status](CAPABILITY_MATRIX.md) · [Contribute](CONTRIBUTING.md) · [Releases](../../releases)

## Try a workflow

1. Open **Open local workspace** and create a note for a lab exercise.
2. Write the equation, paste a code sample and add a diagram. Close and reopen the note.
3. Export a backup before clearing browser data. Guest notes stay in that browser profile. On a shared device, use a separate browser profile.
4. Open a public tool such as `/tools/graph` and enter `1, -5, 6`. Compare the curve with the roots in `/tools/equation`. Download drafts before leaving a tool.

## Run locally

Use Node 22 with TypeScript stripping support and the Bun version pinned in the workflow. Use a disposable directory for test data.

```sh
git clone git@github.com:Jashoskam/JottingsBETAv6.git
cd JottingsBETAv6
bun install --frozen-lockfile
npm run dev
```

Visit http://localhost:3000. Only configure accounts, providers or worker credentials when you need them. Copy `.env.example` to an ignored `.env` and replace placeholders. Never put privileged keys in client variables. Use `npm run verify` for type checking, tests and production builds. The integration suites need loopback sockets.

## What runs where

| Surface | Available | Boundaries |
| --- | --- | --- |
| Web | Guest notebook, Markdown, LaTeX, graphs, flashcards, maps, circuits, quadratic solver | Python requires an isolated worker in production. Cloud features need a configured backend. |
| Mac | Electron workspace with local vault support | The local Apple Silicon build is ad hoc signed. No public notarized installer yet. |
| Android and iOS | Native offline notes, search, Markdown import and export | Development builds. No automatic device sync. |
| [Local studio](docs/LOCAL_LABS.md) | Brief, calculator, artwork, edit list and video recorder at `/labs` | Session-based. Save project and cuts separately. Native handoffs need app testing. |
| Developer JottingLabs | Canvas, project history, workflow definitions, planning, browser frame capture and trimming | Restricted developer preview. AI, app control and rendering depend on specific providers and adapters. |

## Project guides

- [Deployment and release checklist](docs/OPERATIONS.md) and [beta testing](BETA_LAUNCH.md)
- [Studio diagnosis and roadmap](CAPABILITY_MATRIX.md) and [security reporting](SECURITY.md)
- [Code runner configuration](CODE_RUNNER_SETUP.md) and [release notes](RELEASE_NOTES.md)
- [Architecture notes](DOCUMENTATION.md), [historical changes](CHANGELOG.md) and [engineering log](PROGRESS_LOG.md)

The architecture notes and logs record earlier builds. Use the current capability matrix and operations guide for deployment decisions.

If Jottings helps you finish a lab or build a tool, a star helps other developers find it. Small reproducible examples and bug reports are especially welcome.
