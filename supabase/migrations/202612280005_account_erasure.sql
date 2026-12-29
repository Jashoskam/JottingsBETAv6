-- Retriable account erasure: freeze cloud entitlement, remove objects through the
-- Storage API, erase database rows atomically, then remove the Auth account.
BEGIN;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz;
CREATE OR REPLACE FUNCTION public.keep_account_erasure_frozen()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.deletion_requested_at IS NOT NULL THEN
    NEW.deletion_requested_at := OLD.deletion_requested_at;
    NEW.plan_tier := 'free';
  ELSIF NEW.deletion_requested_at IS NOT NULL THEN
    IF COALESCE(auth.role(),'') <> 'service_role' AND current_user NOT IN ('postgres','supabase_admin') THEN
      RAISE EXCEPTION 'Account erasure requires the service role' USING ERRCODE='42501';
    END IF;
    NEW.plan_tier := 'free';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS account_erasure_freeze ON public.profiles;
CREATE TRIGGER account_erasure_freeze BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.keep_account_erasure_frozen();

CREATE OR REPLACE FUNCTION public.begin_account_erasure(p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE public.profiles SET deletion_requested_at=COALESCE(deletion_requested_at,now()),plan_tier='free' WHERE id=p_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account profile not found'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.list_account_erasure_objects(p_user uuid)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE(array_agg(name),ARRAY[]::text[]) FROM (
    SELECT name FROM storage.objects WHERE bucket_id='jotting-files' AND name LIKE p_user::text||'/%' ORDER BY name LIMIT 100
  ) AS objects
  WHERE EXISTS (SELECT 1 FROM public.profiles WHERE id=p_user AND deletion_requested_at IS NOT NULL)
$$;

CREATE OR REPLACE FUNCTION public.erase_account_cloud_rows(p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_user AND deletion_requested_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Account erasure has not been initiated';
  END IF;
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='jotting-files' AND name LIKE p_user::text||'/%') THEN
    RAISE EXCEPTION 'Storage object cleanup incomplete';
  END IF;
  DELETE FROM public.usage_events WHERE user_id=p_user;
  DELETE FROM public.legal_consent_logs WHERE user_id=p_user;
  DELETE FROM public.workspace_members WHERE owner_id=p_user OR user_id=p_user;
  FOREACH t IN ARRAY ARRAY['document_comments','document_versions','mindmaps','workspace_files','jottings','workspaces','user_app_state'] LOOP
    EXECUTE format('DELETE FROM public.%I WHERE auth_user_id=$1 OR (auth_user_id IS NULL AND user_id=$1::text)',t) USING p_user;
  END LOOP;
  DELETE FROM public.unison_users WHERE auth_user_id=p_user OR (auth_user_id IS NULL AND id=p_user::text);
  FOREACH t IN ARRAY ARRAY['studio_comments','studio_artifacts','studio_agent_runs','studio_memories','studio_workflows','studio_brand_kits','studio_projects'] LOOP
    EXECUTE format('DELETE FROM public.%I WHERE auth_user_id=$1',t) USING p_user;
  END LOOP;
  DELETE FROM public.organizations WHERE owner_id=p_user;
  -- Keep the frozen minimal profile until Auth deletion cascades it.
END $$;

REVOKE ALL ON FUNCTION public.begin_account_erasure(uuid), public.list_account_erasure_objects(uuid), public.erase_account_cloud_rows(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_account_erasure(uuid), public.list_account_erasure_objects(uuid), public.erase_account_cloud_rows(uuid) TO service_role;
COMMIT;
