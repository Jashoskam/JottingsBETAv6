BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('44444444-4444-4444-8444-444444444444','free@example.test'),
 ('55555555-5555-4555-8555-555555555555','paid@example.test');
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
UPDATE public.profiles SET plan_tier='pro' WHERE id='55555555-5555-4555-8555-555555555555';
SELECT set_config('request.jwt.claims','{}',true);
INSERT INTO public.jottings(id,user_id,auth_user_id) VALUES ('old-free','44444444-4444-4444-8444-444444444444','44444444-4444-4444-8444-444444444444');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"44444444-4444-4444-8444-444444444444","role":"authenticated"}',true);
DO $$ BEGIN
 IF public.has_cloud_storage() THEN RAISE EXCEPTION 'Free incorrectly entitled'; END IF;
 IF EXISTS (SELECT FROM public.jottings WHERE id='old-free') THEN RAISE EXCEPTION 'Free cloud read allowed'; END IF;
 BEGIN
   INSERT INTO public.workspaces(id,user_id) VALUES ('new-free','44444444-4444-4444-8444-444444444444');
   RAISE EXCEPTION 'Free workspace write allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   PERFORM public.upsert_jotting_cas('{"id":"free-cas"}',NULL);
   RAISE EXCEPTION 'Free CAS allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   INSERT INTO storage.objects(bucket_id,name) VALUES ('jotting-files','44444444-4444-4444-8444-444444444444/file.txt');
   RAISE EXCEPTION 'Free file upload allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   INSERT INTO public.usage_events(user_id,action_type) VALUES ('44444444-4444-4444-8444-444444444444','ai_assist');
   RAISE EXCEPTION 'Free usage record allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}',true);
DO $$ BEGIN
 IF NOT public.has_cloud_storage() THEN RAISE EXCEPTION 'Paid access blocked'; END IF;
 INSERT INTO public.workspaces(id,user_id,auth_user_id) VALUES ('paid-ws','55555555-5555-4555-8555-555555555555','55555555-5555-4555-8555-555555555555');
 INSERT INTO public.jottings(id,user_id,auth_user_id,workspace_id) VALUES ('paid-doc','55555555-5555-4555-8555-555555555555','55555555-5555-4555-8555-555555555555','paid-ws');
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (public.paid_usage_aggregate('55555555-5555-4555-8555-555555555555')->>'documentsCount')::int <> 1 THEN RAISE EXCEPTION 'Paid aggregate incorrect'; END IF;
 IF public.paid_usage_aggregate('44444444-4444-4444-8444-444444444444') IS NOT NULL THEN RAISE EXCEPTION 'Free aggregate should not exist'; END IF;
END $$;
ROLLBACK;
