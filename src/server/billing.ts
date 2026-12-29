import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Express } from 'express';

export function validBillingSignature(body: Buffer, signature: string, secret: string) {
  if (!secret || !Buffer.isBuffer(body) || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  return timingSafeEqual(createHmac('sha256', secret).update(body).digest(), Buffer.from(signature,'hex'));
}

export function registerBilling(app: Express, auth: any, client: () => any) {
  const env = process.env;
  const plans = { pro: env.RAZORPAY_PRO_PLAN_ID, team: env.RAZORPAY_TEAM_PLAN_ID };
  const enabled = env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET &&
    plans.pro && plans.team && plans.pro !== plans.team;
  async function provider(path: string, body?: object) {
    const response = await fetch('https://api.razorpay.com/v1/subscriptions'+path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Basic '+Buffer.from(env.RAZORPAY_KEY_ID+':'+env.RAZORPAY_KEY_SECRET).toString('base64'), 'Content-Type':'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    if (!response.ok) throw new Error('Subscription request failed');
    return await response.json() as any;
  }
  app.post('/api/billing/checkout', auth, async (req:any,res) => {
    const uid = req.authUser?.id;
    const tier = req.body?.tier;
    if (!uid || (tier !== 'team' && tier !== 'pro')) return res.sendStatus(400);
    const db=client();
    if (!enabled || !db) return res.status(503).json({error:'Checkout is currently unavailable.'});
    try {
      const plan = plans[tier as keyof typeof plans];
      const {data:profile,error} = await db.from('profiles').select('plan_tier,deletion_requested_at').eq('id',uid).single();
      if (error || !profile || profile.deletion_requested_at || profile.plan_tier !== 'free') return res.sendStatus(409);
      const {error:reserve} = await db.from('billing_subscriptions').insert({user_id:uid,plan_id:plan,tier});
      if (reserve) {
        const {data:prior} = await db.from('billing_subscriptions').select('subscription_id,tier').eq('user_id',uid).single();
        if (!prior?.subscription_id || prior.tier !== tier) return res.status(409).json({error:'A subscription is already pending. Contact support before starting another.'});
        const current=await provider('/'+encodeURIComponent(prior.subscription_id));
        if (current.status !== 'created' || current.plan_id !== plan) return res.sendStatus(409);
        return res.json({url:current.short_url});
      }
      const sub=await provider('',{plan_id:plan,total_count:12,quantity:1,customer_notify:1,notes:{account:uid}});
      if (!/^sub_[a-z0-9]+$/i.test(sub.id) || sub.plan_id !== plan || !sub.short_url) throw new Error();
      const saved=await db.from('billing_subscriptions').update({subscription_id:sub.id}).eq('user_id',uid).select('user_id').single();
      if (saved.error || !saved.data) throw new Error();
      return res.json({url:sub.short_url});
    } catch { return res.status(503).json({error:'Checkout needs verification. Contact support before retrying.'}); }
  });
  app.post('/api/billing/cancel',auth,async (req:any,res)=>{
    const uid=req.authUser?.id;
    if (!enabled || !uid) return res.sendStatus(503);
    try {
      const {data,error}=await client().from('billing_subscriptions').select('subscription_id,status').eq('user_id',uid).maybeSingle();
      if(error) return res.sendStatus(503);
      if(!data?.subscription_id || ['cancelled','expired','completed'].includes(data.status)) return res.sendStatus(404);
      const result=await provider('/'+encodeURIComponent(data.subscription_id)+'/cancel',{cancel_at_cycle_end:1});
      if(result.id!==data.subscription_id) throw new Error();
      return res.json({scheduled:true});
    } catch { return res.sendStatus(503); }
  });
  app.post('/api/billing/webhook', async (req,res) => {
    if (!enabled || !validBillingSignature(req.body,req.get('x-razorpay-signature')||'',env.RAZORPAY_WEBHOOK_SECRET||'')) return res.sendStatus(401);
    try {
      const event=JSON.parse(req.body.toString('utf8'));
      const id=event.payload?.subscription?.entity?.id;
      if (!/^sub_[a-z0-9]+$/i.test(id)) return res.sendStatus(204);
      const sub=await provider('/'+encodeURIComponent(id));
      if (sub.id !== id) return res.sendStatus(400);
      const db=client();
      const result=await db.rpc('apply_verified_subscription',{p_subscription:id,p_plan:sub.plan_id,p_status:sub.status,p_paid:Number(sub.paid_count||0),p_seen:event.created_at});
      return res.sendStatus(result.error ? 503 : 204);
    } catch { return res.sendStatus(503); }
  });
}
