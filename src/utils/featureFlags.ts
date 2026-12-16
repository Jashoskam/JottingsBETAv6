/**
 * Central Feature Flags — Under Production / Hidden Modules
 *
 * LIVE_PUBLISHING_ENABLED:
 *   STATUS: UNDER PRODUCTION (HIDDEN — NOT EXPOSED ON WEBSITE OR SERVER)
 *   Scope:
 *     - Explore Live Community (`?explore=live`)
 *     - Live Workspaces (`?live-workspace=<slug>`)
 *     - Live Jottings (`?live-jotting=<slug>`)
 *     - Profile modal Live tabs ("Live Workspaces", "Live Jottings", "Explore Live")
 *     - Top bar profile menu Live actions ("Post Workspace Live", "Post a Jotting Live", "Explore Live Community")
 *     - Server `/api/live/*` routes (gated separately by `LIVE_PUBLISHING_UNDER_PRODUCTION_ENABLED` in `server.ts`)
 *
 *   See `README.md` and `DOCUMENTATION.md` ("Under Production — Hidden Modules")
 *   for the remaining development checklist before re-enabling.
 */
export const LIVE_PUBLISHING_ENABLED = false;
