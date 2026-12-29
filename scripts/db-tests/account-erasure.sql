BEGIN;
INSERT INTO auth.users(id,email) VALUES ('88888888-8888-4888-8888-888888888888','erase@example.test');
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
UPDATE public.profiles SET plan_tier='pro' WHERE id='88888888-8888-4888-8888-888888888888';
INSERT INTO public.jottings(id,user_id,auth_user_id) VALUES ('erase-note','88888888-8888-4888-8888-888888888888','88888888-8888-4888-8888-888888888888');
INSERT INTO storage.objects(bucket_id,name,metadata) VALUES ('jotting-files','88888888-8888-4888-8888-888888888888/a.txt','{"size":5}');
SET LOCAL ROLE service_role;
SELECT public.begin_account_erasure('88888888-8888-4888-8888-888888888888');
DO $$ BEGIN
  IF cardinality(public.list_account_erasure_objects('88888888-8888-4888-8888-888888888888')) <> 1 THEN RAISE EXCEPTION 'Object cleanup list incorrect'; END IF;
  BEGIN
    PERFORM public.erase_account_cloud_rows('88888888-8888-4888-8888-888888888888');
    RAISE EXCEPTION 'Erased despite remaining object';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Storage object cleanup incomplete' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;
UPDATE public.profiles SET plan_tier='developer' WHERE id='88888888-8888-4888-8888-888888888888';
DO $$ BEGIN IF (SELECT plan_tier FROM public.profiles WHERE id='88888888-8888-4888-8888-888888888888') <> 'free' THEN RAISE EXCEPTION 'Freeze bypass'; END IF; END $$;
-- Fixture simulates successful Storage API removal (production removes blobs through API).
DELETE FROM storage.objects WHERE name='88888888-8888-4888-8888-888888888888/a.txt';
SET LOCAL ROLE service_role;
SELECT public.erase_account_cloud_rows('88888888-8888-4888-8888-888888888888');
SELECT public.erase_account_cloud_rows('88888888-8888-4888-8888-888888888888');
RESET ROLE;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.jottings WHERE id='erase-note') THEN RAISE EXCEPTION 'Erasure failed'; END IF; END $$;
ROLLBACK;
