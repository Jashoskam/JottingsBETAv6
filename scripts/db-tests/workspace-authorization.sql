-- Run against the disposable CI database after base schema and migration.
BEGIN;
INSERT INTO auth.users (id,email) VALUES
 ('11111111-1111-4111-8111-111111111111','owner@example.test'),
 ('22222222-2222-4222-8222-222222222222','attacker@example.test'),
 ('33333333-3333-4333-8333-333333333333','editor@example.test');
-- These actors are paid; the separate local-only test exercises Free.
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
UPDATE public.profiles SET plan_tier='pro' WHERE id IN ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333');
SELECT set_config('request.jwt.claims','{}',true);
INSERT INTO public.workspaces (id,user_id,auth_user_id) VALUES
 ('private-ws','11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111'),
 ('attacker-ws','22222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222');
INSERT INTO public.jottings (id,user_id,auth_user_id,workspace_id,is_public) VALUES
 ('private-doc','11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','private-ws',true);
-- Simulate an old corrupted membership already stored before the migration.
INSERT INTO public.workspace_members(workspace_id,owner_id,user_id,invited_email,role,status)
VALUES ('private-ws','22222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222','attacker@example.test','owner','active');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","email":"attacker@example.test","role":"authenticated"}',true);
DO $$ BEGIN
 IF public.has_workspace_access('private-ws','viewer') THEN RAISE EXCEPTION 'Forged membership grants access'; END IF;
 IF EXISTS (SELECT FROM public.jottings WHERE id='private-doc') THEN RAISE EXCEPTION 'Public flag bypasses backend share access'; END IF;
 BEGIN
  INSERT INTO public.workspace_members(workspace_id,owner_id,user_id,invited_email,role,status)
  VALUES ('private-ws','22222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222','attacker@example.test','editor','active');
  RAISE EXCEPTION 'Forged insert unexpectedly passed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.upsert_jotting_cas('{"id":"forged-document","workspace_id":"private-ws"}',NULL);
  RAISE EXCEPTION 'CAS inserted into inaccessible workspace';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@example.test","role":"authenticated"}',true);
DO $$ BEGIN
 IF NOT public.owns_workspace('private-ws') THEN RAISE EXCEPTION 'Owner access broken'; END IF;
 INSERT INTO public.workspace_members(workspace_id,owner_id,user_id,invited_email,role,status)
 VALUES ('private-ws','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','editor@example.test','editor','active');
END $$;
SELECT set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","email":"editor@example.test","role":"authenticated"}',true);
DO $$ BEGIN
 IF NOT public.has_workspace_access('private-ws','editor') THEN RAISE EXCEPTION 'Legitimate editor cannot edit'; END IF;
 IF public.owns_workspace('private-ws') THEN RAISE EXCEPTION 'Editor escalated to owner'; END IF;
 UPDATE public.jottings SET title='Editor change' WHERE id='private-doc';
 IF NOT FOUND THEN RAISE EXCEPTION 'Editor update blocked'; END IF;
 BEGIN
   UPDATE public.jottings SET user_id='33333333-3333-4333-8333-333333333333',auth_user_id='33333333-3333-4333-8333-333333333333' WHERE id='private-doc';
   RAISE EXCEPTION 'Editor took ownership';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   PERFORM public.upsert_jotting_cas('{"id":"private-doc","workspace_id":"attacker-ws"}',NULL);
   RAISE EXCEPTION 'CAS moved note to inaccessible workspace';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
