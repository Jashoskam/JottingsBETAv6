# Jottings private beta · 29 December 2026

## Who to invite

Start with ten NIT Silchar students after guest recovery and device tests pass. Expand to 30, then 100 after resolving any loss of work or access between accounts. Keep class work backed up separately during testing.

## Invitation draft

> I’m building Jottings for engineering students. Could you try one real problem from this week’s classes? Open the local workspace without signing up, write a solution, close the tab and reopen it. Tell me where you got stuck and what you’d use again. Keep a separate copy of anything important. Guest notes live in this browser and clearing site data removes them.

Send the verified beta URL with this invite. No invitations have been sent. Use the contact page only after verifying delivery. Until then, collect replies directly. Avoid collecting notebook contents or screenshots of private work.

## Acceptance checks

- Visit the homepage in a new browser profile, decline optional analytics and open the local workspace. Create a note with a distinctive title, reload, disconnect, reopen and search. Confirm edits survive. Export and reopen the file separately.
- Switch from guest to a test account and back. Verify each owner sees only their own data. Inspect network traffic for document writes during ordinary guest and free editing. Exercise browser quota and interrupted writes on disposable data.
- Try /tools/markdown, /tools/latex, /tools/cards, /tools/map, /tools/equation, /tools/graph and /tools/circuit. Verify a downloaded draft opens in a suitable editor. The tools do not autosave. Test /tools/python only with a configured isolated worker and a non-sensitive snippet.
- On both mobile apps, create a note in airplane mode, search, rotate, background, reopen, export a Markdown copy and import it on the other device. Try a read-only destination and a malformed file. Verify the original survives. There is no automatic sync.
- Follow up on day 1 and day 7. Record the number invited, who completed the exercise, who reopened a note and who returned for another assignment, with their permission. Track issues by platform, steps and impact. A lost note or cross-account disclosure stops expansion.

## Operations

Use a private Git remote confirmed by the project owner. Run the production workflow including database authorization and browser recovery before a release. Configure the production app origin and Supabase values in the hosting environment. Check the actual deployment with npm run preflight:production, then verify /api/health and recovery on the hosted URL. Keep the service role key server-only. Keep durable features off on ephemeral storage.

The existing elevated admin overview shows aggregate event counts when durable admin services are enabled. They reset on restart and can include repeats. They cannot establish unique users, retention or billable impressions. Record actual monthly hosting and provider costs, sponsorship income and expenses separately. For a pilot, use one contextual placement on the tools pages with SPONSOR_NAME and an HTTPS SPONSOR_URL. Omit both for no placement. Verify consent rejection prevents analytics requests. Avoid third-party ad scripts and tracking pixels.

## Local builds

- Run `npm run build` for the web bundle and server.
- Run `npm run mobile:android` with Java 17, SDK platform android-37.0 and build tools 37.0.0 for build/android/Jottings-debug.apk. The development key stays in the ignored .jottinglabs-debug directory. Never use it for a store release.
- Run `npm run mobile:ios` on a Mac with Xcode for build/ios/Jottings.app. Run `npm run mobile:ios -- device` to compile the unsigned device variant. The latter needs provisioning and signing before installation.
- Run `bash scripts/pack-local-mac.sh` after the web build for an Apple Silicon development app with a cached Electron archive. This local build has no hosted API origin. Public distribution requires release signing and notarization.
