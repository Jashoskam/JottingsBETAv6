BEGIN;
INSERT INTO auth.users(id,email) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','billing@example.test');
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
SET LOCAL ROLE service_role;
INSERT INTO public.billing_subscriptions(user_id,subscription_id,plan_id,tier) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','sub_test','plan_test','pro');
DO $$ DECLARE uid uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; BEGIN
 PERFORM public.apply_verified_subscription('sub_test','plan_test','active',0,10);
 IF (SELECT plan_tier FROM public.profiles WHERE id=uid) <> 'free' THEN RAISE EXCEPTION 'Unpaid grant'; END IF;
 PERFORM public.apply_verified_subscription('sub_test','plan_test','active',1,11);
 IF (SELECT plan_tier FROM public.profiles WHERE id=uid) <> 'pro' THEN RAISE EXCEPTION 'Paid grant failed'; END IF;
 PERFORM public.apply_verified_subscription('sub_test','plan_test','cancelled',1,12);
 PERFORM public.apply_verified_subscription('sub_test','plan_test','active',1,11);
 IF (SELECT plan_tier FROM public.profiles WHERE id=uid) <> 'free' THEN RAISE EXCEPTION 'Stale reactivation'; END IF;
END $$;
ROLLBACK;
