BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('66666666-6666-4666-8666-666666666666','paid-cas@example.test'),
 ('77777777-7777-4777-8777-777777777777','free-cas@example.test');
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
UPDATE public.profiles SET plan_tier='pro' WHERE id='66666666-6666-4666-8666-666666666666';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"66666666-6666-4666-8666-666666666666","role":"authenticated"}',true);
DO $$
DECLARE result jsonb;
BEGIN
  result := public.upsert_jottings_cas_batch('[{"row":{"id":"cas-test","title":"first"},"expected_revision":0}]');
  IF result->0->>'status' <> 'ok' OR (result->0->>'revision')::int <> 1 THEN RAISE EXCEPTION 'Insert CAS failed: %',result; END IF;
  result := public.upsert_jottings_cas_batch('[{"row":{"id":"cas-test","title":"second"},"expected_revision":1}]');
  IF result->0->>'status' <> 'ok' OR (result->0->>'revision')::int <> 2 THEN RAISE EXCEPTION 'Update CAS failed'; END IF;
  result := public.upsert_jottings_cas_batch('[{"row":{"id":"cas-test","title":"stale"},"expected_revision":1},{"row":{"id":"new-with-stale-rev"},"expected_revision":9}]');
  IF result->0->>'status' <> 'conflict' OR result->1->>'status' <> 'conflict' THEN RAISE EXCEPTION 'Stale or missing row accepted'; END IF;
  result := public.upsert_jottings_cas_batch('[{"row":{"id":"cas-test","title":"future"},"expected_revision":999}]');
  IF result->0->>'status' <> 'conflict' THEN RAISE EXCEPTION 'Future revision accepted'; END IF;
  BEGIN
    UPDATE public.jottings SET title='bypass' WHERE id='cas-test';
    RAISE EXCEPTION 'Direct bypass permitted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF (SELECT title FROM public.jottings WHERE id='cas-test') <> 'second' THEN RAISE EXCEPTION 'Conflict overwrote data'; END IF;
  result := public.upsert_jottings_cas_batch(jsonb_build_array(jsonb_build_object('row',jsonb_build_object('id','oversized','title',repeat('x',16*1024*1024)),'expected_revision',0)));
  IF result->0->>'status' <> 'rejected' THEN RAISE EXCEPTION 'Pro quota bypass accepted'; END IF;
  BEGIN
    INSERT INTO storage.objects(bucket_id,name,metadata) VALUES ('jotting-files','66666666-6666-4666-8666-666666666666/large.bin','{"size":16777216}');
    RAISE EXCEPTION 'Object quota bypass accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  IF public.delete_jotting_cas('cas-test',2) THEN RAISE EXCEPTION 'Active document deleted without trash'; END IF;
  result := public.upsert_jottings_cas_batch('[{"row":{"id":"cas-test","is_deleted":true},"expected_revision":2}]');
  IF result->0->>'status' <> 'ok' THEN RAISE EXCEPTION 'Trash CAS failed'; END IF;
  IF public.delete_jotting_cas('cas-test',2) THEN RAISE EXCEPTION 'Stale delete accepted'; END IF;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"77777777-7777-4777-8777-777777777777","role":"authenticated"}',true);
DO $$ BEGIN
  BEGIN
    PERFORM public.upsert_jottings_cas_batch('[{"row":{"id":"free-cas"},"expected_revision":0}]');
    RAISE EXCEPTION 'Free user wrote cloud content';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ DECLARE bytes bigint; BEGIN
  SELECT used_bytes INTO bytes FROM public.cloud_quota_ledger WHERE owner_key='66666666-6666-4666-8666-666666666666';
  IF bytes IS NULL OR bytes <= 0 THEN RAISE EXCEPTION 'Quota not tracked'; END IF;
  DELETE FROM public.jottings WHERE id='cas-test';
  IF (SELECT used_bytes FROM public.cloud_quota_ledger WHERE owner_key='66666666-6666-4666-8666-666666666666') <> 0 THEN RAISE EXCEPTION 'Quota not released'; END IF;
END $$;
ROLLBACK;
