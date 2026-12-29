BEGIN;
CREATE TABLE IF NOT EXISTS public.billing_subscriptions (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 subscription_id text UNIQUE, plan_id text NOT NULL, tier text NOT NULL CHECK(tier IN ('pro','team')),
 status text NOT NULL DEFAULT 'created', seen bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.billing_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_subscriptions FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.billing_subscriptions TO service_role;
CREATE OR REPLACE FUNCTION public.apply_verified_subscription(p_subscription text,p_plan text,p_status text,p_paid int,p_seen bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE sub public.billing_subscriptions%ROWTYPE;
BEGIN
 SELECT * INTO sub FROM public.billing_subscriptions WHERE subscription_id=p_subscription FOR UPDATE;
 IF NOT FOUND OR sub.plan_id IS DISTINCT FROM p_plan OR p_seen IS NULL OR p_seen < sub.seen THEN RETURN; END IF;
 IF sub.status IN ('cancelled','completed','expired') THEN RETURN; END IF;
 UPDATE public.billing_subscriptions SET status=p_status,seen=p_seen WHERE user_id=sub.user_id;
 IF p_status='active' AND p_paid>0 THEN
   UPDATE public.profiles SET plan_tier=sub.tier,monthly_item_limit=100000 WHERE id=sub.user_id AND deletion_requested_at IS NULL AND plan_tier='free';
 ELSIF p_status IN ('cancelled','completed','expired','halted','paused') THEN
   UPDATE public.profiles SET plan_tier='free',monthly_item_limit=5 WHERE id=sub.user_id AND plan_tier=sub.tier;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.apply_verified_subscription(text,text,text,int,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_verified_subscription(text,text,text,int,bigint) TO service_role;
COMMIT;
