-- Strict revision CAS and bounded transactional batch writes. Apply after paid storage.
BEGIN;
-- Use the primary key for realtime deletes. FULL includes unpublished generated search columns.
ALTER TABLE public.jottings REPLICA IDENTITY DEFAULT;
ALTER TABLE public.workspace_files REPLICA IDENTITY DEFAULT;
CREATE OR REPLACE FUNCTION public.upsert_jotting_cas_paid_internal(
  p_row jsonb,
  p_expected_revision bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id text := p_row->>'id';
  v_uid uuid := auth.uid();
  v_existing public.jottings%ROWTYPE;
  v_next_rev bigint;
  v_saved public.jottings%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_id IS NULL OR length(trim(v_id)) = 0 THEN
    RAISE EXCEPTION 'Unauthorized or invalid jotting id' USING ERRCODE='42501';
  END IF;

  IF p_expected_revision IS NULL OR p_expected_revision < 0 THEN
    RAISE EXCEPTION 'Expected revision required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_existing FROM public.jottings WHERE id = v_id FOR UPDATE;

  IF FOUND THEN
    IF NOT (
      COALESCE(v_existing.auth_user_id::text, v_existing.user_id) = v_uid::text
      OR (v_existing.workspace_id IS NOT NULL AND public.has_workspace_access(v_existing.workspace_id, 'editor'))
    ) THEN
      RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501';
    END IF;

    IF (CASE WHEN p_row ? 'workspace_id' THEN p_row->>'workspace_id' ELSE v_existing.workspace_id END) IS NOT NULL
       AND NOT public.has_workspace_access((CASE WHEN p_row ? 'workspace_id' THEN p_row->>'workspace_id' ELSE v_existing.workspace_id END), 'editor') THEN
      RAISE EXCEPTION 'Forbidden destination workspace' USING ERRCODE = '42501';
    END IF;
    IF COALESCE(v_existing.revision, 1) <> p_expected_revision THEN
      RETURN jsonb_build_object(
        'status', 'conflict',
        'revision', COALESCE(v_existing.revision, 1),
        'current_row', to_jsonb(v_existing)
      );
    END IF;

    v_next_rev := COALESCE(v_existing.revision, 1) + 1;

    UPDATE public.jottings SET
      workspace_id = CASE WHEN p_row ? 'workspace_id' THEN p_row->>'workspace_id' ELSE v_existing.workspace_id END,
      title = COALESCE(p_row->>'title', v_existing.title),
      author = COALESCE(p_row->>'author', v_existing.author),
      tags = COALESCE(p_row->'tags', v_existing.tags),
      properties = COALESCE(p_row->'properties', v_existing.properties),
      blocks = COALESCE(p_row->'blocks', v_existing.blocks),
      notepads = COALESCE(p_row->'notepads', v_existing.notepads),
      version_history = COALESCE(p_row->'version_history', v_existing.version_history),
      doc_type = COALESCE(p_row->>'doc_type', v_existing.doc_type),
      drive_file_id = COALESCE(p_row->>'drive_file_id', v_existing.drive_file_id),
      drive_md_file_id = COALESCE(p_row->>'drive_md_file_id', v_existing.drive_md_file_id),
      drive_synced_at = COALESCE(p_row->>'drive_synced_at', v_existing.drive_synced_at),
      is_public = COALESCE((p_row->>'is_public')::boolean, v_existing.is_public),
      share_slug = CASE WHEN p_row ? 'share_slug' THEN p_row->>'share_slug' ELSE v_existing.share_slug END,
      is_deleted = COALESCE((p_row->>'is_deleted')::boolean, v_existing.is_deleted),
      deleted_at = CASE WHEN p_row ? 'deleted_at' THEN (p_row->>'deleted_at')::timestamptz ELSE v_existing.deleted_at END,
      deleted_from_workspace_id = CASE WHEN p_row ? 'deleted_from_workspace_id' THEN p_row->>'deleted_from_workspace_id' ELSE v_existing.deleted_from_workspace_id END,
      updated_by = COALESCE(p_row->>'updated_by', v_existing.updated_by),
      revision = v_next_rev,
      updated_at = now()
    WHERE id = v_id
    RETURNING * INTO v_saved;
  ELSE
    IF p_row->>'workspace_id' IS NOT NULL
       AND NOT public.has_workspace_access(p_row->>'workspace_id', 'editor') THEN
      RAISE EXCEPTION 'Forbidden destination workspace' USING ERRCODE = '42501';
    END IF;
    IF p_expected_revision <> 0 THEN
      RETURN jsonb_build_object('status', 'conflict', 'revision', 0);
    END IF;
    v_next_rev := 1;
    INSERT INTO public.jottings (
      id, user_id, auth_user_id, workspace_id, title, author, tags, properties,
      blocks, notepads, version_history, doc_type, drive_file_id, drive_md_file_id,
      drive_synced_at, is_public, share_slug, is_deleted, deleted_at,
      deleted_from_workspace_id, revision, updated_by, created_at, updated_at
    ) VALUES (
      v_id,
      v_uid::text,
      v_uid,
      p_row->>'workspace_id',
      COALESCE(p_row->>'title', 'Untitled Jotting'),
      COALESCE(p_row->>'author', 'User'),
      COALESCE(p_row->'tags', '["Jotting"]'::jsonb),
      COALESCE(p_row->'properties', '[]'::jsonb),
      COALESCE(p_row->'blocks', '[]'::jsonb),
      COALESCE(p_row->'notepads', '[]'::jsonb),
      COALESCE(p_row->'version_history', '[]'::jsonb),
      p_row->>'doc_type',
      p_row->>'drive_file_id',
      p_row->>'drive_md_file_id',
      p_row->>'drive_synced_at',
      COALESCE((p_row->>'is_public')::boolean, false),
      p_row->>'share_slug',
      COALESCE((p_row->>'is_deleted')::boolean, false),
      (p_row->>'deleted_at')::timestamptz,
      p_row->>'deleted_from_workspace_id',
      v_next_rev,
      p_row->>'updated_by',
      COALESCE((p_row->>'created_at')::timestamptz, now()),
      now()
    )
    RETURNING * INTO v_saved;
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'revision', v_saved.revision,
    'current_row', to_jsonb(v_saved)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.upsert_jotting_cas_paid_internal(jsonb,bigint) FROM PUBLIC, anon, authenticated, service_role;
-- Prevent direct client mutations from bypassing the revision guard.
REVOKE INSERT, UPDATE, DELETE ON public.jottings FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.upsert_jottings_cas_batch(p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE item jsonb; result jsonb; results jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.has_cloud_storage() THEN
    RAISE EXCEPTION 'Cloud storage requires a paid plan' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) > 20 THEN
    RAISE EXCEPTION 'Expected 0-20 write items' USING ERRCODE = '22023';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY value->'row'->>'id' LOOP
    BEGIN
      result := public.upsert_jotting_cas_paid_internal(item->'row', (item->>'expected_revision')::bigint);
      results := results || jsonb_build_array(jsonb_build_object(
        'id', item->'row'->>'id', 'status', result->>'status', 'revision', result->'revision'));
    EXCEPTION WHEN unique_violation THEN
      results := results || jsonb_build_array(jsonb_build_object('id', item->'row'->>'id', 'status', 'conflict'));
    WHEN insufficient_privilege OR check_violation OR foreign_key_violation OR invalid_parameter_value OR invalid_text_representation THEN
      results := results || jsonb_build_array(jsonb_build_object('id', item->'row'->>'id', 'status', 'rejected'));
    END;
  END LOOP;
  RETURN results;
END;
$$;
REVOKE ALL ON FUNCTION public.upsert_jottings_cas_batch(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_jottings_cas_batch(jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.delete_jotting_cas(p_id text,p_expected_revision bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE doc public.jottings%ROWTYPE; uid uuid := auth.uid();
BEGIN
  IF NOT public.has_cloud_storage() OR uid IS NULL THEN RAISE EXCEPTION 'Cloud storage requires a paid plan' USING ERRCODE='42501'; END IF;
  SELECT * INTO doc FROM public.jottings WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN true; END IF;
  IF COALESCE(doc.auth_user_id::text,doc.user_id) <> uid::text THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  IF p_expected_revision IS NULL OR doc.revision IS DISTINCT FROM p_expected_revision OR doc.is_deleted IS DISTINCT FROM true THEN RETURN false; END IF;
  DELETE FROM public.document_versions WHERE jotting_id=p_id;
  DELETE FROM public.mindmaps WHERE notebook_id=p_id;
  DELETE FROM public.document_comments WHERE doc_id=p_id;
  DELETE FROM public.jottings WHERE id=p_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.delete_jotting_cas(text,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.delete_jotting_cas(text,bigint) TO authenticated;
COMMIT;
