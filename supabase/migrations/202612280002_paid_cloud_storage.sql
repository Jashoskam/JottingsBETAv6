-- Free workspaces are device-only. Retain existing cloud rows for supervised export;
-- never silently erase them. Only trusted profile entitlements can enable cloud writes.
BEGIN;
CREATE OR REPLACE FUNCTION public.has_cloud_storage()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND plan_tier IN ('pro','team','developer')
  );
$$;
REVOKE ALL ON FUNCTION public.has_cloud_storage() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_cloud_storage() TO authenticated, anon, service_role;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['workspaces','jottings','workspace_members','workspace_files','document_versions',
    'mindmaps','document_comments','user_app_state','unison_users','usage_events','organizations',
    'studio_projects','studio_artifacts','studio_brand_kits','studio_memories','studio_agent_runs',
    'studio_workflows','studio_comments']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS paid_cloud_only ON public.%I', t);
      EXECUTE format('CREATE POLICY paid_cloud_only ON public.%I AS RESTRICTIVE FOR ALL TO public USING ((SELECT public.has_cloud_storage())) WITH CHECK ((SELECT public.has_cloud_storage()))', t);
    END IF;
  END LOOP;
END $$;

DROP POLICY IF EXISTS paid_jotting_storage_only ON storage.objects;
CREATE POLICY paid_jotting_storage_only ON storage.objects AS RESTRICTIVE FOR ALL TO public
  USING (bucket_id <> 'jotting-files' OR (SELECT public.has_cloud_storage()))
  WITH CHECK (bucket_id <> 'jotting-files' OR (SELECT public.has_cloud_storage()));

-- The existing CAS function is SECURITY DEFINER and bypasses RLS.
DO $$ BEGIN
  IF to_regprocedure('public.upsert_jotting_cas_paid_internal(jsonb,bigint)') IS NULL THEN
    ALTER FUNCTION public.upsert_jotting_cas(jsonb,bigint) RENAME TO upsert_jotting_cas_paid_internal;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.upsert_jotting_cas_paid_internal(jsonb,bigint) FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.upsert_jotting_cas(p_row jsonb, p_expected_revision bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.has_cloud_storage() THEN RAISE EXCEPTION 'Cloud storage requires a paid plan' USING ERRCODE='42501'; END IF;
  RETURN public.upsert_jotting_cas_paid_internal(p_row, p_expected_revision);
END;
$$;
REVOKE ALL ON FUNCTION public.upsert_jotting_cas(jsonb,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_jotting_cas(jsonb,bigint) TO authenticated;

-- Index filtered owner and chronological queries (canonical and legacy clients).
CREATE INDEX IF NOT EXISTS jottings_auth_updated_idx ON public.jottings(auth_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS jottings_user_updated_idx ON public.jottings(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS workspaces_auth_updated_idx ON public.workspaces(auth_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS workspaces_user_updated_idx ON public.workspaces(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS workspace_files_user_workspace_idx ON public.workspace_files(user_id, workspace_id);
CREATE INDEX IF NOT EXISTS document_versions_user_jotting_idx ON public.document_versions(user_id, jotting_id, created_at DESC);
CREATE INDEX IF NOT EXISTS mindmaps_user_notebook_idx ON public.mindmaps(user_id, notebook_id);
CREATE INDEX IF NOT EXISTS document_comments_user_updated_idx ON public.document_comments(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS usage_events_user_created_idx ON public.usage_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS workspace_members_owner_idx ON public.workspace_members(owner_id);

-- Aggregate at the database, without downloading note blocks, snapshots or file contents.
-- Server-only RPC: caller must authenticate the target ID before invoking it.
CREATE OR REPLACE FUNCTION public.paid_usage_aggregate(p_user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT jsonb_build_object(
 'documentsCount', (SELECT count(*) FROM public.jottings t WHERE (t.auth_user_id=p_user OR (t.auth_user_id IS NULL AND t.user_id=p_user::text))),
 'workspacesCount', (SELECT count(*) FROM public.workspaces t WHERE (t.auth_user_id=p_user OR (t.auth_user_id IS NULL AND t.user_id=p_user::text))),
 'teamMembersCount', (SELECT count(*) FROM public.workspace_members WHERE owner_id=p_user),
 'storageUsedBytes', (
   COALESCE((SELECT sum(pg_column_size(t)) FROM public.jottings t WHERE (t.auth_user_id=p_user OR (t.auth_user_id IS NULL AND t.user_id=p_user::text))),0) +
   COALESCE((SELECT sum(pg_column_size(t)) FROM public.workspaces t WHERE (t.auth_user_id=p_user OR (t.auth_user_id IS NULL AND t.user_id=p_user::text))),0) +
   COALESCE((SELECT sum(pg_column_size(t)+CASE WHEN t.storage_path IS NOT NULL THEN GREATEST(t.size_bytes,0) ELSE 0 END) FROM public.workspace_files t WHERE (t.auth_user_id=p_user OR (t.auth_user_id IS NULL AND t.user_id=p_user::text))),0) +
   COALESCE((SELECT sum(pg_column_size(t)) FROM public.document_versions t WHERE (t.auth_user_id=p_user OR (t.auth_user_id IS NULL AND t.user_id=p_user::text))),0) +
   COALESCE((SELECT sum(pg_column_size(t)) FROM public.mindmaps t WHERE (t.auth_user_id=p_user OR (t.auth_user_id IS NULL AND t.user_id=p_user::text))),0) +
   COALESCE((SELECT sum(pg_column_size(t)) FROM public.document_comments t WHERE (t.auth_user_id=p_user OR (t.auth_user_id IS NULL AND t.user_id=p_user::text))),0) +
   COALESCE((SELECT sum(pg_column_size(t)) FROM public.user_app_state t WHERE (t.auth_user_id=p_user OR (t.auth_user_id IS NULL AND t.user_id=p_user::text))),0)
 ),
 'aiRunsThisMonth', (SELECT count(*) FROM public.usage_events WHERE user_id=p_user AND action_type='ai_assist' AND created_at>=date_trunc('month', now())),
 'codeRunsThisMonth', (SELECT count(*) FROM public.usage_events WHERE user_id=p_user AND action_type='code_execute' AND created_at>=date_trunc('month', now())),
 'events', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.created_at DESC) FROM (
   SELECT id,action_type,workspace_id,resource_id,created_at FROM public.usage_events WHERE user_id=p_user
     AND created_at>=date_trunc('month',now()) ORDER BY created_at DESC LIMIT 100
 ) e),'[]'::jsonb)
 ) WHERE EXISTS (SELECT 1 FROM public.profiles WHERE id=p_user AND plan_tier IN ('pro','team','developer'));
$$;
REVOKE ALL ON FUNCTION public.paid_usage_aggregate(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.paid_usage_aggregate(uuid) TO service_role;
COMMIT;
