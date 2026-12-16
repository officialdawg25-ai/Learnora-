import { useEffect, useState } from 'react'
import { Check, CreditCard, Gauge, LoaderCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'

// Plans and usage for the signed-in user's active workspace. Prices and limits
// come from the database (subscription_plans / plan_features); usage comes from
// my_entitlements(). This page never grants access itself: a plan becomes active
// only after a verified PayFast notification.
type Plan = { code: string; audience: string; tier: string; name: string; description: string; billing_interval: string | null; amount_minor: number; self_serve: boolean; is_default_free: boolean; sort_order: number }
type PlanFeature = { plan_code: string; feature_code: string; usage_limit: number | null; limit_period: string | null }
type Feature = { code: string; name: string }
type Ent = { allowed: boolean; plan_name?: string; limit: number | null; used: number | null; remaining: number | null; period?: string; reason?: string }
type Sub = { id: string; plan_code: string; status: string; current_period_end: string | null; cancel_at_period_end: boolean }
const zar = (minor: number) => 'R' + (minor / 100).toLocaleString('en-ZA', { minimumFractionDigits: minor % 100 ? 2 : 0 })
const audienceFor = (role: string) => role === 'parent_guardian' ? 'parent_guardian' : role === 'educator' ? 'educator' : role === 'institution' ? 'institution' : 'learner'

export default function PlansWorkspace({ role, onNotice }: { role: string; onNotice: (s: string) => void }) {
  const audience = audienceFor(role)
  const [plans, setPlans] = useState<Plan[]>([]), [pf, setPf] = useState<PlanFeature[]>([]), [features, setFeatures] = useState<Feature[]>([])
  const [ents, setEnts] = useState<Record<string, Ent>>({}), [subs, setSubs] = useState<Sub[]>([]), [loading, setLoading] = useState(true), [busy, setBusy] = useState('')
  async function load() {
    if (!supabase) return; setLoading(true)
    const [p, f, x, e, s] = await Promise.all([
      supabase.from('subscription_plans').select('code,audience,tier,name,description,billing_interval,amount_minor,self_serve,is_default_free,sort_order').eq('audience', audience).order('sort_order'),
      supabase.from('plan_features').select('plan_code,feature_code,usage_limit,limit_period'),
      supabase.from('platform_features').select('code,name'),
      supabase.rpc('my_entitlements'),
      supabase.from('billing_subscriptions').select('id,plan_code,status,current_period_end,cancel_at_period_end').in('status', ['active', 'past_due', 'cancelled', 'pending']).order('created_at', { ascending: false })])
    if (p.error || f.error || x.error) onNotice('Plans could not be loaded. Please try again.')
    setPlans((p.data ?? []) as Plan[]); setPf((f.data ?? []) as PlanFeature[]); setFeatures((x.data ?? []) as Feature[])
    setEnts(((e.data as any)?.features ?? {}) as Record<string, Ent>); setSubs((s.data ?? []) as Sub[]); setLoading(false)
  }
  useEffect(() => { void load() }, [audience])
  useEffect(() => { const q = new URLSearchParams(location.search); if (q.get('subscription') === 'return') onNotice('Thank you. Your plan activates as soon as PayFast confirms the payment, usually within a minute.'); if (q.get('subscription') === 'cancel') onNotice('Checkout was cancelled. You have not been charged.') }, [])
  const name = (code: string) => features.find(f => f.code === code)?.name ?? code
  const current = subs.find(s => plans.some(p => p.code === s.plan_code) && s.status !== 'pending' && (!s.current_period_end || new Date(s.current_period_end) > new Date()))
  async function subscribe(plan: Plan) {
    if (!supabase) return; setBusy(plan.code)
    const { data, error } = await supabase.functions.invoke('subscription-checkout', { body: { action: 'checkout', plan_code: plan.code } })
    setBusy('')
    if (error || !data?.checkout_url) { let body: any = data; try { body = body ?? await (error as any)?.context?.json?.() } catch { /* none */ } onNotice(body?.error || 'Checkout could not be started.'); return }
    location.assign(data.checkout_url)
  }
  async function cancel(sub: Sub) {
    if (!supabase || !confirm('Cancel this subscription? You keep your plan until the end of the period you have paid for.')) return
    setBusy(sub.id)
    const { data, error } = await supabase.functions.invoke('subscription-checkout', { body: { action: 'cancel', subscription_id: sub.id } })
    setBusy('')
    if (error || !data?.cancelled) { let body: any = data; try { body = body ?? await (error as any)?.context?.json?.() } catch { /* none */ } onNotice(body?.error || 'Cancellation failed.'); return }
    onNotice(data.access_until ? `Cancelled. Your plan stays active until ${new Date(data.access_until).toLocaleDateString('en-ZA')}.` : 'Cancelled.'); await load()
  }
  const metered = Object.entries(ents).filter(([code, e]) => e.allowed && e.limit !== null && pf.some(x => x.feature_code === code && plans.some(p => p.code === x.plan_code)))

  return <section className="plans-workspace">
    <header className="plans-intro"><p className="eyebrow">PLANS & USAGE · PRICES IN SOUTH AFRICAN RAND, VAT INCLUSIVE WHERE APPLICABLE</p><h1>Learn on your terms.</h1><p>Everything you have already bought stays yours. Plans add AI help, exam preparation and deeper insight. Cancel any time; you keep access until the end of the period you paid for.</p></header>
    {loading ? <p className="discover-empty"><LoaderCircle size={16} /> Loading plans…</p> : <>
      {metered.length > 0 && <div className="plans-usage" aria-label="Your usage"><h2><Gauge size={17} /> Your usage</h2>{metered.map(([code, e]) => { const pct = e.limit ? Math.min(100, Math.round(((e.used ?? 0) / e.limit) * 100)) : 0; return <div key={code} className="usage-row"><span>{name(code)}</span><div className="usage-bar" role="meter" aria-valuemin={0} aria-valuemax={e.limit ?? 0} aria-valuenow={e.used ?? 0} aria-label={name(code)}><i style={{ width: pct + '%' }} /></div><small>{e.used} of {e.limit} {e.period === 'month' ? 'this month' : 'today'}</small></div> })}</div>}
      {current && <div className="plans-current"><CreditCard size={17} /><div><strong>{plans.find(p => p.code === current.plan_code)?.name}</strong><small>{current.status === 'cancelled' || current.cancel_at_period_end ? `Cancelled · active until ${current.current_period_end ? new Date(current.current_period_end).toLocaleDateString('en-ZA') : 'period end'}` : `Renews ${current.current_period_end ? new Date(current.current_period_end).toLocaleDateString('en-ZA') : ''}`}</small></div>{current.status !== 'cancelled' && <button className="text-button" disabled={busy === current.id} onClick={() => void cancel(current)}>Cancel subscription</button>}</div>}
      <div className="plans-grid">{plans.map(p => { const own = pf.filter(x => x.plan_code === p.code); const isCurrent = current ? current.plan_code === p.code : p.is_default_free; return <article key={p.code} className={'plan-card' + (isCurrent ? ' current' : '')}>
        <p className="eyebrow">{p.tier.replace('_', ' ').toUpperCase()}</p><h2>{p.name}</h2>
        <p className="plan-price">{p.amount_minor > 0 ? <><strong>{zar(p.amount_minor)}</strong><span>/{p.billing_interval === 'year' ? 'year' : 'month'}</span></> : p.is_default_free ? <strong>Free</strong> : <strong>Contact us</strong>}</p>
        <p className="plan-desc">{p.description}</p>
        <ul>{own.map(x => <li key={x.feature_code}><Check size={13} />{name(x.feature_code)}{x.usage_limit !== null ? ` · ${x.usage_limit} per ${x.limit_period}` : ''}</li>)}</ul>
        {isCurrent ? <span className="plan-badge">Your plan</span> : p.amount_minor > 0 && p.self_serve && !current ? <button className="button button-dark" disabled={busy === p.code} onClick={() => void subscribe(p)}>{busy === p.code ? 'Opening PayFast…' : 'Choose plan'}</button> : !p.self_serve && !p.is_default_free ? <span className="plan-badge">Quoted on request</span> : null}
      </article> })}</div>
      <p className="form-hint">Payments are processed by PayFast. Learnora never sees or stores your card details. Proposed launch pricing; subject to change with notice to subscribers.</p>
    </>}
  </section>
}
