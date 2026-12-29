-- Apply to staging after the base schema; this migration is intentionally idempotent.
BEGIN;

-- Prefer the canonical auth foreign key. Only fall back to legacy user_id when it is absent.
CREATE OR REPLACE FUNCTION public.owns_workspace(target_ws_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.workspaces w
    WHERE w.id = target_ws_id
      AND COALESCE(w.auth_user_id::text, w.user_id) = auth.uid()::text
  );
$$;
REVOKE ALL ON FUNCTION public.owns_workspace(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owns_workspace(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_workspace_access(target_ws_id text, min_role text DEFAULT 'viewer')
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
    AND min_role IN ('viewer', 'editor', 'admin', 'owner')
    AND (
      public.owns_workspace(target_ws_id)
      OR EXISTS (
        SELECT 1 FROM public.workspace_members m
        JOIN public.workspaces w ON w.id = m.workspace_id
        WHERE m.workspace_id = target_ws_id
          AND m.owner_id::text = COALESCE(w.auth_user_id::text, w.user_id)
          AND m.status = 'active'
          AND (
            m.user_id = auth.uid()
            OR (m.user_id IS NULL AND NULLIF(auth.jwt()->>'email', '') IS NOT NULL
                AND lower(m.invited_email) = lower(auth.jwt()->>'email'))
          )
          AND (min_role = 'viewer'
               OR (min_role = 'editor' AND m.role IN ('owner', 'admin', 'editor'))
               OR (min_role = 'admin' AND m.role IN ('owner', 'admin')))
      )
    );
$$;

-- Membership rows cannot be self-issued for an arbitrary workspace.
DROP POLICY IF EXISTS ws_members_select ON public.workspace_members;
DROP POLICY IF EXISTS ws_members_insert ON public.workspace_members;
DROP POLICY IF EXISTS ws_members_update ON public.workspace_members;
DROP POLICY IF EXISTS ws_members_delete ON public.workspace_members;
CREATE POLICY ws_members_select ON public.workspace_members FOR SELECT TO authenticated USING (
  public.owns_workspace(workspace_id)
  OR (status = 'active' AND public.has_workspace_access(workspace_id, 'viewer'))
  OR user_id = auth.uid()
  OR (user_id IS NULL AND NULLIF(auth.jwt()->>'email', '') IS NOT NULL
      AND lower(invited_email) = lower(auth.jwt()->>'email'))
);
CREATE POLICY ws_members_insert ON public.workspace_members FOR INSERT TO authenticated WITH CHECK (
  auth.uid() = owner_id AND public.owns_workspace(workspace_id) AND role IN ('admin', 'editor', 'viewer')
);
CREATE POLICY ws_members_update ON public.workspace_members FOR UPDATE TO authenticated USING (
  public.owns_workspace(workspace_id)
) WITH CHECK (
  auth.uid() = owner_id AND public.owns_workspace(workspace_id) AND role IN ('admin', 'editor', 'viewer')
);
CREATE POLICY ws_members_delete ON public.workspace_members FOR DELETE TO authenticated USING (public.owns_workspace(workspace_id));

-- A link-scoped, expiry-aware share must be resolved by the backend, not by a
-- direct table SELECT that exposes every public note and its raw metadata.
DROP POLICY IF EXISTS jottings_public_viewer_select ON public.jottings;
CREATE POLICY jottings_public_viewer_select ON public.jottings FOR SELECT USING (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text
  OR (workspace_id IS NOT NULL AND public.has_workspace_access(workspace_id, 'viewer'))
);

-- Canonical ownership is also used by all direct workspace/document/file policies.
DROP POLICY IF EXISTS workspaces_select ON public.workspaces;
DROP POLICY IF EXISTS workspaces_insert ON public.workspaces;
DROP POLICY IF EXISTS workspaces_update ON public.workspaces;
DROP POLICY IF EXISTS workspaces_delete ON public.workspaces;
CREATE POLICY workspaces_select ON public.workspaces FOR SELECT USING (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text OR public.has_workspace_access(id, 'viewer')
);
CREATE POLICY workspaces_insert ON public.workspaces FOR INSERT WITH CHECK (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text
);
CREATE POLICY workspaces_update ON public.workspaces FOR UPDATE USING (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text OR public.has_workspace_access(id, 'editor')
) WITH CHECK (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text OR public.has_workspace_access(id, 'editor')
);
CREATE POLICY workspaces_delete ON public.workspaces FOR DELETE USING (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text
);

DROP POLICY IF EXISTS jottings_owner_insert ON public.jottings;
DROP POLICY IF EXISTS jottings_owner_update ON public.jottings;
DROP POLICY IF EXISTS jottings_owner_delete ON public.jottings;
CREATE POLICY jottings_owner_insert ON public.jottings FOR INSERT WITH CHECK (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text
  AND (workspace_id IS NULL OR public.has_workspace_access(workspace_id, 'editor'))
);
CREATE POLICY jottings_owner_update ON public.jottings FOR UPDATE USING (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text OR public.has_workspace_access(workspace_id, 'editor')
) WITH CHECK (
  (COALESCE(auth_user_id::text, user_id) = auth.uid()::text OR public.has_workspace_access(workspace_id, 'editor'))
  AND (workspace_id IS NULL OR public.has_workspace_access(workspace_id, 'editor'))
);
CREATE POLICY jottings_owner_delete ON public.jottings FOR DELETE USING (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text
);

DROP POLICY IF EXISTS workspace_files_select ON public.workspace_files;
DROP POLICY IF EXISTS workspace_files_insert ON public.workspace_files;
DROP POLICY IF EXISTS workspace_files_update ON public.workspace_files;
DROP POLICY IF EXISTS workspace_files_delete ON public.workspace_files;
CREATE POLICY workspace_files_select ON public.workspace_files FOR SELECT USING (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text OR public.has_workspace_access(workspace_id, 'viewer')
);
CREATE POLICY workspace_files_insert ON public.workspace_files FOR INSERT WITH CHECK (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text
  AND (workspace_id IS NULL OR public.has_workspace_access(workspace_id, 'editor'))
);
CREATE POLICY workspace_files_update ON public.workspace_files FOR UPDATE USING (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text OR public.has_workspace_access(workspace_id, 'editor')
) WITH CHECK (
  (COALESCE(auth_user_id::text, user_id) = auth.uid()::text OR public.has_workspace_access(workspace_id, 'editor'))
  AND (workspace_id IS NULL OR public.has_workspace_access(workspace_id, 'editor'))
);
CREATE POLICY workspace_files_delete ON public.workspace_files FOR DELETE USING (
  COALESCE(auth_user_id::text, user_id) = auth.uid()::text
);

-- Direct writes AND security-definer CAS updates must respect ownership and target workspace access.
CREATE OR REPLACE FUNCTION public.enforce_workspace_record_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp
AS $$
DECLARE
  actor uuid := auth.uid();
  target_ws text;
BEGIN
  -- Service-role data migration and trusted server operations have no end-user identity.
  IF actor IS NULL OR auth.role() = 'service_role' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.auth_user_id::text, NEW.user_id) IS DISTINCT FROM actor::text
       OR (NEW.auth_user_id IS NOT NULL AND NEW.user_id IS DISTINCT FROM actor::text) THEN
      RAISE EXCEPTION 'Cannot assign another owner' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NEW.user_id IS DISTINCT FROM OLD.user_id OR (NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
       AND NOT (OLD.auth_user_id IS NULL AND OLD.user_id = actor::text AND NEW.auth_user_id = actor)) THEN
      RAISE EXCEPTION 'Record ownership cannot be changed' USING ERRCODE = '42501';
    END IF;
    IF NEW.org_id IS DISTINCT FROM OLD.org_id THEN
      RAISE EXCEPTION 'Record organization cannot be changed by a client' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_TABLE_NAME IN ('jottings', 'workspace_files') THEN
    target_ws := to_jsonb(NEW)->>'workspace_id';
    IF TG_OP = 'UPDATE' AND target_ws IS DISTINCT FROM (to_jsonb(OLD)->>'workspace_id')
       AND COALESCE(OLD.auth_user_id::text, OLD.user_id) <> actor::text THEN
      RAISE EXCEPTION 'Only the record owner can move it between workspaces' USING ERRCODE = '42501';
    END IF;
    IF target_ws IS NOT NULL AND NOT public.has_workspace_access(target_ws, 'editor') THEN
      RAISE EXCEPTION 'No write access to destination workspace' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'jottings' AND TG_OP = 'UPDATE'
     AND COALESCE(OLD.auth_user_id::text, OLD.user_id) <> actor::text THEN
    IF (to_jsonb(NEW)->'is_public') IS DISTINCT FROM (to_jsonb(OLD)->'is_public')
       OR (to_jsonb(NEW)->'share_slug') IS DISTINCT FROM (to_jsonb(OLD)->'share_slug') THEN
      RAISE EXCEPTION 'Only the note owner can change link sharing' USING ERRCODE = '42501';
    END IF;
    IF (SELECT COALESCE(jsonb_agg(p ORDER BY p->>'key'), '[]'::jsonb)
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(to_jsonb(NEW)->'properties') = 'array'
                                     THEN to_jsonb(NEW)->'properties' ELSE '[]'::jsonb END) p
        WHERE p->>'key' ~ '^__unison_.*share')
       IS DISTINCT FROM
       (SELECT COALESCE(jsonb_agg(p ORDER BY p->>'key'), '[]'::jsonb)
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(to_jsonb(OLD)->'properties') = 'array'
                                     THEN to_jsonb(OLD)->'properties' ELSE '[]'::jsonb END) p
        WHERE p->>'key' ~ '^__unison_.*share') THEN
      RAISE EXCEPTION 'Only the note owner can change sharing metadata' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_workspace_record_identity ON public.workspaces;
CREATE TRIGGER trg_workspace_record_identity BEFORE INSERT OR UPDATE ON public.workspaces
FOR EACH ROW EXECUTE FUNCTION public.enforce_workspace_record_identity();
DROP TRIGGER IF EXISTS trg_jotting_record_identity ON public.jottings;
CREATE TRIGGER trg_jotting_record_identity BEFORE INSERT OR UPDATE ON public.jottings
FOR EACH ROW EXECUTE FUNCTION public.enforce_workspace_record_identity();
DROP TRIGGER IF EXISTS trg_workspace_file_record_identity ON public.workspace_files;
CREATE TRIGGER trg_workspace_file_record_identity BEFORE INSERT OR UPDATE ON public.workspace_files
FOR EACH ROW EXECUTE FUNCTION public.enforce_workspace_record_identity();

CREATE OR REPLACE FUNCTION public.upsert_jotting_cas(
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
    RAISE EXCEPTION 'Unauthorized or invalid jotting id';
  END IF;

  SELECT * INTO v_existing FROM public.jottings WHERE id = v_id FOR UPDATE;

  IF FOUND THEN
    IF NOT (
      COALESCE(v_existing.auth_user_id::text, v_existing.user_id) = v_uid::text
      OR (v_existing.workspace_id IS NOT NULL AND public.has_workspace_access(v_existing.workspace_id, 'editor'))
    ) THEN
      RAISE EXCEPTION 'Forbidden';
    END IF;

    IF COALESCE(p_row->>'workspace_id', v_existing.workspace_id) IS NOT NULL
       AND NOT public.has_workspace_access(COALESCE(p_row->>'workspace_id', v_existing.workspace_id), 'editor') THEN
      RAISE EXCEPTION 'Forbidden destination workspace' USING ERRCODE = '42501';
    END IF;
    IF p_expected_revision IS NOT NULL AND COALESCE(v_existing.revision, 1) > p_expected_revision THEN
      RETURN jsonb_build_object(
        'status', 'conflict',
        'revision', COALESCE(v_existing.revision, 1),
        'current_row', to_jsonb(v_existing)
      );
    END IF;

    v_next_rev := GREATEST(COALESCE(v_existing.revision, 1), COALESCE(p_expected_revision, 1)) + 1;

    UPDATE public.jottings SET
      workspace_id = COALESCE(p_row->>'workspace_id', v_existing.workspace_id),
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
      share_slug = COALESCE(p_row->>'share_slug', v_existing.share_slug),
      is_deleted = COALESCE((p_row->>'is_deleted')::boolean, v_existing.is_deleted),
      deleted_at = CASE WHEN p_row ? 'deleted_at' THEN (p_row->>'deleted_at')::timestamptz ELSE v_existing.deleted_at END,
      deleted_from_workspace_id = COALESCE(p_row->>'deleted_from_workspace_id', v_existing.deleted_from_workspace_id),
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
    v_next_rev := GREATEST(COALESCE(p_expected_revision, 1), 1);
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


-- Other personal records use canonical ownership rather than either of two supplied IDs.
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['document_versions','mindmaps','document_comments','user_app_state'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_select', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_insert', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_update', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_delete', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT USING (COALESCE(auth_user_id::text,user_id) = auth.uid()::text)', tbl || '_select', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (COALESCE(auth_user_id::text,user_id) = auth.uid()::text)', tbl || '_insert', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE USING (COALESCE(auth_user_id::text,user_id) = auth.uid()::text) WITH CHECK (COALESCE(auth_user_id::text,user_id) = auth.uid()::text)', tbl || '_update', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE USING (COALESCE(auth_user_id::text,user_id) = auth.uid()::text)', tbl || '_delete', tbl);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_personal_record_identity ON public.%I', tbl);
    EXECUTE format('CREATE TRIGGER trg_personal_record_identity BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.enforce_workspace_record_identity()', tbl);
  END LOOP;
END $$;

-- Old invalid membership rows are retained for review but no longer authorize access.
CREATE INDEX IF NOT EXISTS idx_workspace_members_active_lookup
  ON public.workspace_members(workspace_id, owner_id, user_id) WHERE status = 'active';
COMMIT;
