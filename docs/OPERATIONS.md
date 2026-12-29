# Deployment and releases

## Render

Deploy a reviewed commit from main using the root Dockerfile. Use one instance until file-backed services have been replaced. Configure APP_URL, ALLOWED_ORIGINS, SUPABASE_URL, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY and the server-only SUPABASE_SECRET_KEY. Use HTTPS origins and configure the corresponding authentication redirects. Check the values in the deployment environment with `NODE_ENV=production npm run preflight:production`. This checks configuration only.

Keep JOTTINGS_DURABLE_STATE false on ephemeral storage. Durable operation requires a persistent mount, JOTTINGS_STATE_DIR, backups, independent signing secrets and reviewed access lists. Set STUDIO_OWNER_USER_ID only for the designated developer. Never expose it as a general shared Studio account.

Back up the database first. Test the schema and numbered migrations 001 through 006 on staging. Use the database authorization job for ordering and regression checks. Check a restore before live migration. No production data is necessary for CI.

## Verification

Check /api/health and set the repository Actions variable SITE_URL to the verified HTTPS origin. Run Check deployed Jottings manually with the origin after the first Render deployment. Push checks may start before Render finishes. Automatic post-deployment checks require a successful GitHub deployment status event. Confirm the deployment revision separately.

The public smoke test exercises guest entry, reload, responsive menus, eight tool surfaces, public pages and sample calculations. Python is checked for its control only. Account, billing, private sharing, AI, media and external application runs need isolated test accounts and configured providers. Do not use production customer accounts.

## Release

Review the source diff and production checks. Run CodeRabbit on the pull request after enabling its GitHub App for this repository. Resolve findings and require human approval for sensitive changes. After merge, tag the verified main commit with a version such as v2.0.0-beta.1 using SSH. Publish verified beta runs the project checks, builds the Linux container, checks its startup and publishes a versioned GHCR image and GitHub prerelease. It requires repository Actions permissions for packages and releases. Confirm package visibility and test a clean pull. The first publication can be private. Never ship development signing keys or local state.

If verification fails, stop rollout. Restore the previous known-good image by digest and recheck health and guest recovery. Restore database backups only through a separately reviewed recovery plan. A container rollback cannot undo a database migration.
