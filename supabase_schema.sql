-- ============================================================================
-- Jotting Workspace - Multi-Tenant SaaS Supabase PostgreSQL Schema & RLS
-- ============================================================================
-- SAFE TO RUN ON AN EXISTING OR FRESH SUPABASE PROJECT:
--   * Uses CREATE TABLE IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
--     CREATE INDEX IF NOT EXISTS, and idempotent DO $$ blocks.
--   * Includes auth.users(id) foreign keys, organizations/org_id multi-tenancy,
--     explicit SELECT/INSERT/UPDATE/DELETE RLS policies on every table, and the
--     on_auth_user_created Postgres trigger for automatic public.profiles creation.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. SaaS Profiles Table (auto-populated via on_auth_user_created trigger)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  avatar_url text,
  plan_tier text NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'pro', 'team', 'developer')),
  monthly_item_limit integer NOT NULL DEFAULT 5,
  terms_accepted_at timestamptz,
  terms_version text DEFAULT '2026.1',
  privacy_accepted_at timestamptz,
  cookie_consent jsonb DEFAULT '{"essential":true,"preferences":true,"diagnostics":false,"version":"2026.1"}'::jsonb,
  marketing_consent boolean NOT NULL DEFAULT false,
  marketing_consent_updated_at timestamptz,
  dpa_accepted_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Automatic Trigger: Create row in public.profiles on new auth.users signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url, plan_tier, monthly_item_limit)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'user'), '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url',
    'free',
    5
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
        updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 2. Multi-Tenant Organizations
CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'My Organization',
  slug text,
  plan_tier text NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'pro', 'team', 'developer')),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 3. Team Member Invites & Role Management
CREATE TABLE IF NOT EXISTS public.workspace_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL,
  org_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  invited_email text NOT NULL,
  role text NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active')),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 4. Usage Telemetry & Exportable Reports
CREATE TABLE IF NOT EXISTS public.usage_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  workspace_id text,
  action_type text NOT NULL,
  resource_id text,
  tokens_used integer DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

-- 4b. UNISON Legal Consent & GDPR Audit Log
CREATE TABLE IF NOT EXISTS public.legal_consent_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_code text NOT NULL,
  document_version text NOT NULL DEFAULT '2026.1',
  action text NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

-- 5. Core Workspace & Document Tables
CREATE TABLE IF NOT EXISTS public.unison_users (
  id text PRIMARY KEY,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  name text,
  unison_id text,
  avatar_url text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.workspaces (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  name text NOT NULL DEFAULT 'My Workspace',
  description text DEFAULT '',
  icon text,
  color text,
  document_ids jsonb DEFAULT '[]'::jsonb,
  course jsonb,
  chat_messages jsonb DEFAULT '[]'::jsonb,
  drive_folder_id text,
  notepads jsonb DEFAULT '[]'::jsonb,
  updated_by text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.jottings (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  workspace_id text,
  title text DEFAULT 'Untitled Jotting',
  author text DEFAULT 'User',
  tags jsonb DEFAULT '["Jotting"]'::jsonb,
  properties jsonb DEFAULT '[]'::jsonb,
  blocks jsonb DEFAULT '[]'::jsonb,
  notepads jsonb DEFAULT '[]'::jsonb,
  version_history jsonb DEFAULT '[]'::jsonb,
  doc_type text,
  drive_file_id text,
  drive_md_file_id text,
  drive_synced_at text,
  is_public boolean DEFAULT false,
  share_slug text,
  is_deleted boolean DEFAULT false,
  deleted_at timestamptz,
  deleted_from_workspace_id text,
  revision bigint DEFAULT 1,
  updated_by text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.document_versions (
  id text PRIMARY KEY,
  jotting_id text NOT NULL,
  user_id text NOT NULL,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  title text,
  blocks jsonb DEFAULT '[]'::jsonb,
  version_name text,
  updated_by text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.mindmaps (
  id text PRIMARY KEY,
  notebook_id text NOT NULL,
  user_id text NOT NULL,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  file_name text,
  tree jsonb DEFAULT '{}'::jsonb,
  layout_mode text DEFAULT 'mindmap',
  map_density text DEFAULT 'comfortable',
  map_style text DEFAULT 'bubbles',
  updated_by text,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.workspace_files (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  workspace_id text,
  parent_id text,
  name text NOT NULL,
  node_type text NOT NULL DEFAULT 'file',
  mime_type text,
  language text,
  content text,
  storage_path text,
  public_url text,
  size_bytes bigint DEFAULT 0,
  size_label text,
  is_expanded boolean DEFAULT true,
  is_starred boolean DEFAULT false,
  is_jotting_file boolean DEFAULT false,
  drive_file_id text,
  drive_folder_id text,
  updated_by text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.document_comments (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  doc_id text,
  block_id text,
  author text DEFAULT 'Reviewer',
  avatar_color text DEFAULT '#6366f1',
  content text NOT NULL DEFAULT '',
  tag text DEFAULT 'Review',
  selected_text text,
  is_resolved boolean DEFAULT false,
  replies jsonb DEFAULT '[]'::jsonb,
  updated_by text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_app_state (
  user_id text PRIMARY KEY,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  settings jsonb DEFAULT '{}'::jsonb,
  theme text DEFAULT 'dark',
  user_plan text DEFAULT 'free',
  editing_mode text DEFAULT 'live',
  ui_state jsonb DEFAULT '{}'::jsonb,
  bookmarked_doc_ids jsonb DEFAULT '[]'::jsonb,
  custom_templates jsonb DEFAULT '[]'::jsonb,
  custom_plugins jsonb DEFAULT '[]'::jsonb,
  enabled_plugin_ids jsonb DEFAULT '[]'::jsonb,
  attachments jsonb DEFAULT '[]'::jsonb,
  selected_source_ids jsonb DEFAULT '[]'::jsonb,
  quick_links jsonb DEFAULT '[]'::jsonb,
  flashcards jsonb DEFAULT '[]'::jsonb,
  updated_by text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 6. Additive Column Safety Migrations
ALTER TABLE public.unison_users ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL;
ALTER TABLE public.jottings ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.jottings ADD COLUMN IF NOT EXISTS org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL;
ALTER TABLE public.jottings ADD COLUMN IF NOT EXISTS is_public boolean DEFAULT false;
ALTER TABLE public.jottings ADD COLUMN IF NOT EXISTS share_slug text;
ALTER TABLE public.jottings ADD COLUMN IF NOT EXISTS is_deleted boolean DEFAULT false;
ALTER TABLE public.jottings ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.jottings ADD COLUMN IF NOT EXISTS deleted_from_workspace_id text;
ALTER TABLE public.jottings ADD COLUMN IF NOT EXISTS revision bigint DEFAULT 1;
ALTER TABLE public.document_versions ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.document_versions ADD COLUMN IF NOT EXISTS org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL;
ALTER TABLE public.mindmaps ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.mindmaps ADD COLUMN IF NOT EXISTS org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL;
ALTER TABLE public.workspace_files ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.workspace_files ADD COLUMN IF NOT EXISTS org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL;
ALTER TABLE public.document_comments ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.document_comments ADD COLUMN IF NOT EXISTS org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL;
ALTER TABLE public.user_app_state ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.user_app_state ADD COLUMN IF NOT EXISTS org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS terms_version text DEFAULT '2026.1';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS privacy_accepted_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cookie_consent jsonb DEFAULT '{"essential":true,"preferences":true,"diagnostics":false,"version":"2026.1"}'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS marketing_consent boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS marketing_consent_updated_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS dpa_accepted_at timestamptz;

-- 7. Performance Indexes
CREATE INDEX IF NOT EXISTS idx_organizations_owner ON public.organizations (owner_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_ws ON public.workspace_members (workspace_id, owner_id);
CREATE INDEX IF NOT EXISTS idx_usage_events_user_created ON public.usage_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_legal_consent_logs_user ON public.legal_consent_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jottings_user_updated ON public.jottings (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_jottings_workspace ON public.jottings (workspace_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_jottings_share_slug ON public.jottings (share_slug) WHERE share_slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_workspaces_user_updated ON public.workspaces (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_workspace_files_user_ws ON public.workspace_files (user_id, workspace_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_doc_versions_jotting_user ON public.document_versions (jotting_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mindmaps_notebook_user ON public.mindmaps (notebook_id, user_id);
CREATE INDEX IF NOT EXISTS idx_document_comments_user_updated ON public.document_comments (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_document_comments_doc ON public.document_comments (doc_id);

-- 7b. PostgreSQL Full-Text Search (tsvector + GIN)
ALTER TABLE public.jottings ADD COLUMN IF NOT EXISTS search_tsv tsvector
  GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(blocks::text, ''))
  ) STORED;
CREATE INDEX IF NOT EXISTS idx_jottings_search_tsv ON public.jottings USING GIN (search_tsv);

ALTER TABLE public.workspace_files ADD COLUMN IF NOT EXISTS search_tsv tsvector
  GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(name, '') || ' ' || coalesce(content, ''))
  ) STORED;
CREATE INDEX IF NOT EXISTS idx_workspace_files_search_tsv ON public.workspace_files USING GIN (search_tsv);

-- 7c. Multi-Tenant Workspace Membership Helper & Optimistic Revision CAS RPC
CREATE OR REPLACE FUNCTION public.has_workspace_access(target_ws_id text, min_role text DEFAULT 'viewer')
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspaces w
    WHERE w.id = target_ws_id
      AND (w.auth_user_id = auth.uid() OR w.user_id = auth.uid()::text)
  )
  OR EXISTS (
    SELECT 1
    FROM public.workspace_members m
    WHERE m.workspace_id = target_ws_id
      AND m.status = 'active'
      AND (
        m.user_id = auth.uid()
        OR lower(m.invited_email) = lower(COALESCE(auth.jwt()->>'email', ''))
      )
      AND (
        min_role = 'viewer'
        OR (min_role = 'editor' AND m.role IN ('owner', 'admin', 'editor'))
        OR (min_role = 'admin' AND m.role IN ('owner', 'admin'))
        OR (min_role = 'owner' AND m.role = 'owner')
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.upsert_jotting_cas(
  p_row jsonb,
  p_expected_revision bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
      v_existing.auth_user_id = v_uid
      OR v_existing.user_id = v_uid::text
      OR (v_existing.workspace_id IS NOT NULL AND public.has_workspace_access(v_existing.workspace_id, 'editor'))
    ) THEN
      RAISE EXCEPTION 'Forbidden';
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

-- 8. Storage Bucket & Authenticated Owner-Scoped Storage Policies
INSERT INTO storage.buckets (id, name, public)
VALUES ('jotting-files', 'jotting-files', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DO $$
BEGIN
  DROP POLICY IF EXISTS jotting_files_public_read ON storage.objects;
  DROP POLICY IF EXISTS jotting_files_insert ON storage.objects;
  DROP POLICY IF EXISTS jotting_files_update ON storage.objects;
  DROP POLICY IF EXISTS jotting_files_delete ON storage.objects;

  CREATE POLICY jotting_files_public_read ON storage.objects FOR SELECT USING (
    bucket_id = 'jotting-files'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
  CREATE POLICY jotting_files_insert ON storage.objects FOR INSERT WITH CHECK (
    bucket_id = 'jotting-files'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
  CREATE POLICY jotting_files_update ON storage.objects FOR UPDATE USING (
    bucket_id = 'jotting-files'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  ) WITH CHECK (
    bucket_id = 'jotting-files'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
  CREATE POLICY jotting_files_delete ON storage.objects FOR DELETE USING (
    bucket_id = 'jotting-files'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
END $$;

-- 9. Strict Row-Level Security (RLS) on Every Table (SELECT, INSERT, UPDATE, DELETE)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_consent_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unison_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jottings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mindmaps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_app_state ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- profiles
  DROP POLICY IF EXISTS profiles_select ON public.profiles;
  DROP POLICY IF EXISTS profiles_insert ON public.profiles;
  DROP POLICY IF EXISTS profiles_update ON public.profiles;
  DROP POLICY IF EXISTS profiles_delete ON public.profiles;
  CREATE POLICY profiles_select ON public.profiles FOR SELECT USING (auth.uid() = id);
  CREATE POLICY profiles_insert ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);
  CREATE POLICY profiles_update ON public.profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
  CREATE POLICY profiles_delete ON public.profiles FOR DELETE USING (auth.uid() = id);

  -- organizations
  DROP POLICY IF EXISTS orgs_select ON public.organizations;
  DROP POLICY IF EXISTS orgs_insert ON public.organizations;
  DROP POLICY IF EXISTS orgs_update ON public.organizations;
  DROP POLICY IF EXISTS orgs_delete ON public.organizations;
  CREATE POLICY orgs_select ON public.organizations FOR SELECT USING (auth.uid() = owner_id);
  CREATE POLICY orgs_insert ON public.organizations FOR INSERT WITH CHECK (auth.uid() = owner_id);
  CREATE POLICY orgs_update ON public.organizations FOR UPDATE USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
  CREATE POLICY orgs_delete ON public.organizations FOR DELETE USING (auth.uid() = owner_id);

  -- workspace_members
  DROP POLICY IF EXISTS ws_members_select ON public.workspace_members;
  DROP POLICY IF EXISTS ws_members_insert ON public.workspace_members;
  DROP POLICY IF EXISTS ws_members_update ON public.workspace_members;
  DROP POLICY IF EXISTS ws_members_delete ON public.workspace_members;
  CREATE POLICY ws_members_select ON public.workspace_members FOR SELECT USING (auth.uid() = owner_id OR auth.uid() = user_id OR lower(invited_email) = lower(COALESCE(auth.jwt()->>'email', '')));
  CREATE POLICY ws_members_insert ON public.workspace_members FOR INSERT WITH CHECK (auth.uid() = owner_id);
  CREATE POLICY ws_members_update ON public.workspace_members FOR UPDATE USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
  CREATE POLICY ws_members_delete ON public.workspace_members FOR DELETE USING (auth.uid() = owner_id);

  -- usage_events
  DROP POLICY IF EXISTS usage_events_select ON public.usage_events;
  DROP POLICY IF EXISTS usage_events_insert ON public.usage_events;
  DROP POLICY IF EXISTS usage_events_update ON public.usage_events;
  DROP POLICY IF EXISTS usage_events_delete ON public.usage_events;
  CREATE POLICY usage_events_select ON public.usage_events FOR SELECT USING (auth.uid() = user_id);
  CREATE POLICY usage_events_insert ON public.usage_events FOR INSERT WITH CHECK (auth.uid() = user_id);
  CREATE POLICY usage_events_update ON public.usage_events FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  CREATE POLICY usage_events_delete ON public.usage_events FOR DELETE USING (auth.uid() = user_id);

  -- legal_consent_logs
  DROP POLICY IF EXISTS legal_consent_logs_select ON public.legal_consent_logs;
  DROP POLICY IF EXISTS legal_consent_logs_insert ON public.legal_consent_logs;
  DROP POLICY IF EXISTS legal_consent_logs_delete ON public.legal_consent_logs;
  CREATE POLICY legal_consent_logs_select ON public.legal_consent_logs FOR SELECT USING (auth.uid() = user_id);
  CREATE POLICY legal_consent_logs_insert ON public.legal_consent_logs FOR INSERT WITH CHECK (auth.uid() = user_id);
  CREATE POLICY legal_consent_logs_delete ON public.legal_consent_logs FOR DELETE USING (auth.uid() = user_id);

  -- unison_users
  DROP POLICY IF EXISTS unison_users_app_access ON public.unison_users;
  DROP POLICY IF EXISTS unison_users_select ON public.unison_users;
  DROP POLICY IF EXISTS unison_users_insert ON public.unison_users;
  DROP POLICY IF EXISTS unison_users_update ON public.unison_users;
  DROP POLICY IF EXISTS unison_users_delete ON public.unison_users;
  CREATE POLICY unison_users_select ON public.unison_users FOR SELECT USING (auth.uid()::text = id OR auth.uid() = auth_user_id);
  CREATE POLICY unison_users_insert ON public.unison_users FOR INSERT WITH CHECK (auth.uid()::text = id OR auth.uid() = auth_user_id);
  CREATE POLICY unison_users_update ON public.unison_users FOR UPDATE USING (auth.uid()::text = id OR auth.uid() = auth_user_id) WITH CHECK (auth.uid()::text = id OR auth.uid() = auth_user_id);
  CREATE POLICY unison_users_delete ON public.unison_users FOR DELETE USING (auth.uid()::text = id OR auth.uid() = auth_user_id);

  -- workspaces (owner OR active workspace_members collaborator)
  DROP POLICY IF EXISTS workspaces_app_access ON public.workspaces;
  DROP POLICY IF EXISTS workspaces_select ON public.workspaces;
  DROP POLICY IF EXISTS workspaces_insert ON public.workspaces;
  DROP POLICY IF EXISTS workspaces_update ON public.workspaces;
  DROP POLICY IF EXISTS workspaces_delete ON public.workspaces;
  CREATE POLICY workspaces_select ON public.workspaces FOR SELECT USING (
    auth.uid()::text = user_id OR auth.uid() = auth_user_id OR public.has_workspace_access(id, 'viewer')
  );
  CREATE POLICY workspaces_insert ON public.workspaces FOR INSERT WITH CHECK (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY workspaces_update ON public.workspaces FOR UPDATE USING (
    auth.uid()::text = user_id OR auth.uid() = auth_user_id OR public.has_workspace_access(id, 'editor')
  ) WITH CHECK (
    auth.uid()::text = user_id OR auth.uid() = auth_user_id OR public.has_workspace_access(id, 'editor')
  );
  CREATE POLICY workspaces_delete ON public.workspaces FOR DELETE USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id);

  -- jottings (owner OR active workspace_members collaborator OR authenticated public viewer)
  DROP POLICY IF EXISTS jottings_public_viewer_select ON public.jottings;
  DROP POLICY IF EXISTS jottings_app_access ON public.jottings;
  DROP POLICY IF EXISTS jottings_owner_insert ON public.jottings;
  DROP POLICY IF EXISTS jottings_owner_update ON public.jottings;
  DROP POLICY IF EXISTS jottings_owner_delete ON public.jottings;
  CREATE POLICY jottings_public_viewer_select ON public.jottings FOR SELECT USING (
    auth.uid()::text = user_id
    OR auth.uid() = auth_user_id
    OR (workspace_id IS NOT NULL AND public.has_workspace_access(workspace_id, 'viewer'))
    OR (auth.uid() IS NOT NULL AND COALESCE(is_public, false) = true)
  );
  CREATE POLICY jottings_owner_insert ON public.jottings FOR INSERT WITH CHECK (
    auth.uid()::text = user_id
    OR auth.uid() = auth_user_id
    OR (workspace_id IS NOT NULL AND public.has_workspace_access(workspace_id, 'editor'))
  );
  CREATE POLICY jottings_owner_update ON public.jottings FOR UPDATE USING (
    auth.uid()::text = user_id
    OR auth.uid() = auth_user_id
    OR (workspace_id IS NOT NULL AND public.has_workspace_access(workspace_id, 'editor'))
  ) WITH CHECK (
    auth.uid()::text = user_id
    OR auth.uid() = auth_user_id
    OR (workspace_id IS NOT NULL AND public.has_workspace_access(workspace_id, 'editor'))
  );
  CREATE POLICY jottings_owner_delete ON public.jottings FOR DELETE USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id);

  -- document_versions
  DROP POLICY IF EXISTS document_versions_app_access ON public.document_versions;
  DROP POLICY IF EXISTS document_versions_select ON public.document_versions;
  DROP POLICY IF EXISTS document_versions_insert ON public.document_versions;
  DROP POLICY IF EXISTS document_versions_update ON public.document_versions;
  DROP POLICY IF EXISTS document_versions_delete ON public.document_versions;
  CREATE POLICY document_versions_select ON public.document_versions FOR SELECT USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY document_versions_insert ON public.document_versions FOR INSERT WITH CHECK (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY document_versions_update ON public.document_versions FOR UPDATE USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id) WITH CHECK (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY document_versions_delete ON public.document_versions FOR DELETE USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id);

  -- mindmaps
  DROP POLICY IF EXISTS mindmaps_app_access ON public.mindmaps;
  DROP POLICY IF EXISTS mindmaps_select ON public.mindmaps;
  DROP POLICY IF EXISTS mindmaps_insert ON public.mindmaps;
  DROP POLICY IF EXISTS mindmaps_update ON public.mindmaps;
  DROP POLICY IF EXISTS mindmaps_delete ON public.mindmaps;
  CREATE POLICY mindmaps_select ON public.mindmaps FOR SELECT USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY mindmaps_insert ON public.mindmaps FOR INSERT WITH CHECK (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY mindmaps_update ON public.mindmaps FOR UPDATE USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id) WITH CHECK (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY mindmaps_delete ON public.mindmaps FOR DELETE USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id);

  -- workspace_files (owner OR active workspace_members collaborator)
  DROP POLICY IF EXISTS workspace_files_app_access ON public.workspace_files;
  DROP POLICY IF EXISTS workspace_files_select ON public.workspace_files;
  DROP POLICY IF EXISTS workspace_files_insert ON public.workspace_files;
  DROP POLICY IF EXISTS workspace_files_update ON public.workspace_files;
  DROP POLICY IF EXISTS workspace_files_delete ON public.workspace_files;
  CREATE POLICY workspace_files_select ON public.workspace_files FOR SELECT USING (
    auth.uid()::text = user_id
    OR auth.uid() = auth_user_id
    OR (workspace_id IS NOT NULL AND public.has_workspace_access(workspace_id, 'viewer'))
  );
  CREATE POLICY workspace_files_insert ON public.workspace_files FOR INSERT WITH CHECK (
    auth.uid()::text = user_id
    OR auth.uid() = auth_user_id
    OR (workspace_id IS NOT NULL AND public.has_workspace_access(workspace_id, 'editor'))
  );
  CREATE POLICY workspace_files_update ON public.workspace_files FOR UPDATE USING (
    auth.uid()::text = user_id
    OR auth.uid() = auth_user_id
    OR (workspace_id IS NOT NULL AND public.has_workspace_access(workspace_id, 'editor'))
  ) WITH CHECK (
    auth.uid()::text = user_id
    OR auth.uid() = auth_user_id
    OR (workspace_id IS NOT NULL AND public.has_workspace_access(workspace_id, 'editor'))
  );
  CREATE POLICY workspace_files_delete ON public.workspace_files FOR DELETE USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id);

  -- document_comments
  DROP POLICY IF EXISTS document_comments_app_access ON public.document_comments;
  DROP POLICY IF EXISTS document_comments_select ON public.document_comments;
  DROP POLICY IF EXISTS document_comments_insert ON public.document_comments;
  DROP POLICY IF EXISTS document_comments_update ON public.document_comments;
  DROP POLICY IF EXISTS document_comments_delete ON public.document_comments;
  CREATE POLICY document_comments_select ON public.document_comments FOR SELECT USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY document_comments_insert ON public.document_comments FOR INSERT WITH CHECK (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY document_comments_update ON public.document_comments FOR UPDATE USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id) WITH CHECK (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY document_comments_delete ON public.document_comments FOR DELETE USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id);

  -- user_app_state
  DROP POLICY IF EXISTS user_app_state_app_access ON public.user_app_state;
  DROP POLICY IF EXISTS user_app_state_select ON public.user_app_state;
  DROP POLICY IF EXISTS user_app_state_insert ON public.user_app_state;
  DROP POLICY IF EXISTS user_app_state_update ON public.user_app_state;
  DROP POLICY IF EXISTS user_app_state_delete ON public.user_app_state;
  CREATE POLICY user_app_state_select ON public.user_app_state FOR SELECT USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY user_app_state_insert ON public.user_app_state FOR INSERT WITH CHECK (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY user_app_state_update ON public.user_app_state FOR UPDATE USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id) WITH CHECK (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
  CREATE POLICY user_app_state_delete ON public.user_app_state FOR DELETE USING (auth.uid()::text = user_id OR auth.uid() = auth_user_id);
END $$;

-- 9b. Entitlement Column Protection Triggers (block direct client PostgREST self-upgrades)
CREATE OR REPLACE FUNCTION public.protect_profile_entitlements()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.plan_tier := 'free';
      NEW.monthly_item_limit := 5;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.plan_tier IS DISTINCT FROM OLD.plan_tier
         OR NEW.monthly_item_limit IS DISTINCT FROM OLD.monthly_item_limit THEN
        RAISE EXCEPTION 'Plan entitlement fields can only be modified by verified backend billing or admin services';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_entitlements ON public.profiles;
CREATE TRIGGER trg_protect_profile_entitlements
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_entitlements();

CREATE OR REPLACE FUNCTION public.protect_user_app_state_entitlements()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.user_plan := 'free';
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.user_plan IS DISTINCT FROM OLD.user_plan THEN
        NEW.user_plan := OLD.user_plan;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_user_app_state_entitlements ON public.user_app_state;
CREATE TRIGGER trg_protect_user_app_state_entitlements
  BEFORE INSERT OR UPDATE ON public.user_app_state
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_user_app_state_entitlements();

-- 10. Realtime Replication
ALTER TABLE public.jottings REPLICA IDENTITY DEFAULT;
ALTER TABLE public.workspaces REPLICA IDENTITY FULL;
ALTER TABLE public.workspace_files REPLICA IDENTITY DEFAULT;
ALTER TABLE public.document_versions REPLICA IDENTITY FULL;
ALTER TABLE public.mindmaps REPLICA IDENTITY FULL;
ALTER TABLE public.document_comments REPLICA IDENTITY FULL;
ALTER TABLE public.user_app_state REPLICA IDENTITY FULL;

DO $$
DECLARE
  t text;
  tables_to_add text[] := ARRAY[
    'jottings',
    'workspaces',
    'workspace_files',
    'document_versions',
    'mindmaps',
    'document_comments',
    'user_app_state',
    'workspace_members'
  ];
BEGIN
  FOREACH t IN ARRAY tables_to_add LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN undefined_object THEN NULL;
    END;
  END LOOP;
END $$;

-- 11. JottingLabs Universal Agentic Creative Workspace Tables & RLS
CREATE TABLE IF NOT EXISTS public.studio_projects (
  id text PRIMARY KEY,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text DEFAULT '',
  scope text NOT NULL DEFAULT 'private',
  workspace_name text NOT NULL DEFAULT 'Northlight Studio',
  brand_kit_id text,
  nodes jsonb NOT NULL DEFAULT '[]'::jsonb,
  edges jsonb NOT NULL DEFAULT '[]'::jsonb,
  connected_apps jsonb NOT NULL DEFAULT '[]'::jsonb,
  share_slug text,
  share_role text DEFAULT 'owner',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_artifacts (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES public.studio_projects(id) ON DELETE CASCADE,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  kind text NOT NULL,
  source_application text NOT NULL DEFAULT 'JottingLabs',
  mime_type text NOT NULL DEFAULT 'text/plain',
  version integer NOT NULL DEFAULT 1,
  editable_native_format boolean DEFAULT false,
  file_location text,
  url text,
  content text,
  versions jsonb NOT NULL DEFAULT '[]'::jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_brand_kits (
  id text PRIMARY KEY,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  tagline text DEFAULT '',
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_memories (
  id text PRIMARY KEY,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  scope text NOT NULL DEFAULT 'project',
  project_id text,
  brand_kit_id text,
  memory_key text NOT NULL,
  memory_value text NOT NULL,
  source text DEFAULT 'User',
  confidence numeric DEFAULT 0.9,
  enabled boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_agent_runs (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES public.studio_projects(id) ON DELETE CASCADE,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  objective text NOT NULL,
  provider_id text NOT NULL,
  model text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  tasks jsonb NOT NULL DEFAULT '[]'::jsonb,
  summary text,
  error text,
  duration_ms integer,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.studio_workflows (
  id text PRIMARY KEY,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'Custom',
  description text DEFAULT '',
  definition jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_comments (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES public.studio_projects(id) ON DELETE CASCADE,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  node_id text,
  video_timestamp_sec numeric,
  author_name text NOT NULL,
  author_email text,
  body text NOT NULL,
  resolved boolean DEFAULT false,
  approval_state text,
  replies jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.studio_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_brand_kits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_comments ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  DROP POLICY IF EXISTS studio_projects_owner ON public.studio_projects;
  CREATE POLICY studio_projects_owner ON public.studio_projects USING (auth.uid() = auth_user_id) WITH CHECK (auth.uid() = auth_user_id);

  DROP POLICY IF EXISTS studio_artifacts_owner ON public.studio_artifacts;
  CREATE POLICY studio_artifacts_owner ON public.studio_artifacts USING (auth.uid() = auth_user_id) WITH CHECK (auth.uid() = auth_user_id);

  DROP POLICY IF EXISTS studio_brand_kits_owner ON public.studio_brand_kits;
  CREATE POLICY studio_brand_kits_owner ON public.studio_brand_kits USING (auth.uid() = auth_user_id) WITH CHECK (auth.uid() = auth_user_id);

  DROP POLICY IF EXISTS studio_memories_owner ON public.studio_memories;
  CREATE POLICY studio_memories_owner ON public.studio_memories USING (auth.uid() = auth_user_id) WITH CHECK (auth.uid() = auth_user_id);

  DROP POLICY IF EXISTS studio_agent_runs_owner ON public.studio_agent_runs;
  CREATE POLICY studio_agent_runs_owner ON public.studio_agent_runs USING (auth.uid() = auth_user_id) WITH CHECK (auth.uid() = auth_user_id);

  DROP POLICY IF EXISTS studio_workflows_owner ON public.studio_workflows;
  CREATE POLICY studio_workflows_owner ON public.studio_workflows USING (auth.uid() = auth_user_id) WITH CHECK (auth.uid() = auth_user_id);

  DROP POLICY IF EXISTS studio_comments_owner ON public.studio_comments;
  CREATE POLICY studio_comments_owner ON public.studio_comments USING (auth.uid() = auth_user_id) WITH CHECK (auth.uid() = auth_user_id);
END $$;


-- 2026-12-28: workspace authorization hardening (also available as a standalone migration).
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
