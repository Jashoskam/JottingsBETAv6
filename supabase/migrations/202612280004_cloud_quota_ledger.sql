-- Transactional logical-content budget; not a measurement of physical database disk.
BEGIN;
CREATE TABLE IF NOT EXISTS public.cloud_quota_ledger (
  owner_key text PRIMARY KEY,
  used_bytes bigint NOT NULL DEFAULT 0 CHECK (used_bytes >= 0)
);
REVOKE ALL ON public.cloud_quota_ledger FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.cloud_quota_ledger ENABLE ROW LEVEL SECURITY;
INSERT INTO public.cloud_quota_ledger(owner_key) VALUES ('!global') ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.cloud_quota_owner(p_table text, p_row jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
 SELECT CASE WHEN p_row IS NULL THEN NULL WHEN p_table = 'objects' THEN split_part(p_row->>'name','/',1)
 WHEN p_table IN ('organizations','workspace_members') THEN p_row->>'owner_id'
 ELSE COALESCE(p_row->>'auth_user_id',p_row->>'user_id','!legacy') END
$$;

CREATE OR REPLACE FUNCTION public.cloud_quota_bytes(p_table text, p_row jsonb)
RETURNS bigint LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
 SELECT CASE WHEN p_row IS NULL THEN 0
 WHEN p_table = 'objects' THEN CASE WHEN p_row->>'bucket_id'='jotting-files' THEN
   octet_length(p_row::text)::bigint + CASE WHEN COALESCE(p_row->'metadata'->>'size','') ~ '^[0-9]{1,15}$'
     THEN (p_row->'metadata'->>'size')::bigint ELSE 0 END ELSE 0 END
 ELSE octet_length(p_row::text)::bigint END
$$;

CREATE OR REPLACE FUNCTION public.cloud_quota_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE old_row jsonb; new_row jsonb; owner text; previous_owner text;
  delta bigint; old_bytes bigint; new_bytes bigint; owner_used bigint; total_used bigint;
  shared_used bigint; tier text; cap bigint;
BEGIN
  IF TG_OP <> 'INSERT' THEN old_row := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN new_row := to_jsonb(NEW); END IF;
  old_bytes := public.cloud_quota_bytes(TG_TABLE_NAME,old_row);
  new_bytes := public.cloud_quota_bytes(TG_TABLE_NAME,new_row);
  IF old_bytes = 0 AND new_bytes = 0 THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  previous_owner := public.cloud_quota_owner(TG_TABLE_NAME,old_row);
  owner := CASE WHEN new_bytes = 0 THEN COALESCE(previous_owner,'!legacy') ELSE COALESCE(public.cloud_quota_owner(TG_TABLE_NAME,new_row),'!legacy') END;
  IF owner = '!global' OR (old_bytes > 0 AND new_bytes > 0 AND previous_owner IS DISTINCT FROM owner) THEN
    RAISE EXCEPTION 'Cloud content ownership cannot be reassigned' USING ERRCODE='42501';
  END IF;
  delta := new_bytes-old_bytes;
  -- Lock a single counter before checking and adjusting all owner/global totals.
  SELECT used_bytes INTO total_used FROM public.cloud_quota_ledger WHERE owner_key='!global' FOR UPDATE;
  INSERT INTO public.cloud_quota_ledger(owner_key) VALUES (owner) ON CONFLICT DO NOTHING;
  SELECT used_bytes INTO owner_used FROM public.cloud_quota_ledger WHERE owner_key=owner FOR UPDATE;
  SELECT plan_tier INTO tier FROM public.profiles WHERE id::text=owner;
  cap := CASE tier WHEN 'developer' THEN 524288000 WHEN 'team' THEN 31457280 WHEN 'pro' THEN 15728640 ELSE 0 END;
  IF delta > 0 THEN
    IF owner_used + delta > cap OR total_used + delta > 524288000 THEN
      RAISE EXCEPTION 'Cloud storage allocation exceeded' USING ERRCODE='23514';
    END IF;
    IF tier <> 'developer' THEN
      SELECT COALESCE(sum(l.used_bytes),0) INTO shared_used FROM public.cloud_quota_ledger l
      LEFT JOIN public.profiles p ON p.id::text=l.owner_key
      WHERE l.owner_key <> '!global' AND p.plan_tier IS DISTINCT FROM 'developer';
      IF shared_used + delta > 314572800 THEN
        RAISE EXCEPTION 'Shared cloud storage allocation exceeded' USING ERRCODE='23514';
      END IF;
    END IF;
  END IF;
  UPDATE public.cloud_quota_ledger SET used_bytes=used_bytes+delta WHERE owner_key=owner;
  UPDATE public.cloud_quota_ledger SET used_bytes=used_bytes+delta WHERE owner_key='!global';
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
REVOKE ALL ON FUNCTION public.cloud_quota_guard() FROM PUBLIC, anon, authenticated, service_role;

-- Seed existing content under exclusive locks, then enforce all future deltas.
-- Existing oversized vaults can shrink/delete; no content is removed by this migration.
DO $$
DECLARE t text; tbl regclass; tables text[] := ARRAY[
  'public.jottings','public.workspaces','public.workspace_files','public.document_versions',
  'public.mindmaps','public.document_comments','public.user_app_state','public.organizations',
  'public.workspace_members','public.studio_projects','public.studio_artifacts','public.studio_brand_kits',
  'public.studio_memories','public.studio_agent_runs','public.studio_workflows','public.studio_comments',
  'storage.objects'];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    tbl := to_regclass(t);
    IF tbl IS NOT NULL THEN EXECUTE format('LOCK TABLE %s IN SHARE ROW EXCLUSIVE MODE',tbl); END IF;
  END LOOP;
  DELETE FROM public.cloud_quota_ledger WHERE owner_key <> '!global';
  FOREACH t IN ARRAY tables LOOP
    tbl := to_regclass(t);
    IF tbl IS NULL THEN CONTINUE; END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS cloud_quota_guard ON %s',tbl);
    EXECUTE format('INSERT INTO public.cloud_quota_ledger(owner_key,used_bytes)
      SELECT COALESCE(public.cloud_quota_owner(%L,to_jsonb(r)),''!legacy''), sum(public.cloud_quota_bytes(%L,to_jsonb(r)))
      FROM %s r WHERE public.cloud_quota_bytes(%L,to_jsonb(r))>0 GROUP BY 1
      ON CONFLICT (owner_key) DO UPDATE SET used_bytes=public.cloud_quota_ledger.used_bytes+EXCLUDED.used_bytes',
      split_part(t,'.',2),split_part(t,'.',2),tbl,split_part(t,'.',2));
    EXECUTE format('CREATE TRIGGER cloud_quota_guard AFTER INSERT OR UPDATE OR DELETE ON %s FOR EACH ROW EXECUTE FUNCTION public.cloud_quota_guard()',tbl);
  END LOOP;
  UPDATE public.cloud_quota_ledger SET used_bytes=(SELECT COALESCE(sum(used_bytes),0) FROM public.cloud_quota_ledger WHERE owner_key <> '!global') WHERE owner_key='!global';
END $$;

CREATE OR REPLACE FUNCTION public.paid_usage_aggregate(p_user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT jsonb_build_object(
 'documentsCount', (SELECT count(*) FROM public.jottings t WHERE (t.auth_user_id=p_user OR (t.auth_user_id IS NULL AND t.user_id=p_user::text))),
 'workspacesCount', (SELECT count(*) FROM public.workspaces t WHERE (t.auth_user_id=p_user OR (t.auth_user_id IS NULL AND t.user_id=p_user::text))),
 'teamMembersCount', (SELECT count(*) FROM public.workspace_members WHERE owner_id=p_user),
 'storageUsedBytes', COALESCE((SELECT used_bytes FROM public.cloud_quota_ledger WHERE owner_key=p_user::text),0),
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
