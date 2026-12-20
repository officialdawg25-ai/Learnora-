import { useEffect, useMemo, useState } from 'react'
import { Check, CreditCard, Gauge, HandHeart, LoaderCircle, PiggyBank, Sparkles } from 'lucide-react'
import { supabase } from '../../lib/supabase'

// Plans and usage for the signed-in user's active workspace. Prices and limits
// come from the database (subscription_plans / plan_features); usage comes from
// my_entitlements() and the credit bank from my_credit_bank(). This page never
// grants access itself: a paid plan becomes active only after a verified PayFast
// notification, and Learnora Access only after a reviewer approves it.
type Plan = { code: string; audience: string; tier: string; name: string; description: string; billing_interval: string | null; amount_minor: number; self_serve: boolean; is_default_free: boolean; sort_order: number; highlights: string[] | null; covers_linked_learner_plan: string | null; max_linked_learners: number | null }
type PlanFeature = { plan_code: string; feature_code: string; usage_limit: number | null; limit_period: string | null }
type Feature = { code: string; name: string }
type Ent = { allowed: boolean; plan_name?: string; limit: number | null; used: number | null; remaining: number | null; period?: string; reason?: string }
type Sub = { id: string; plan_code: string; provider: string; status: string; current_period_end: string | null; cancel_at_period_end: boolean }
type Bank = { feature: string; name: string; plan_name: string; daily_limit: number | null; remaining_today: number | null; banked: number; bank_cap: number | null; bank_expiry_days: number | null; expiring_within_7_days: number; next_expiry: string | null; pool_balance: number | null; pool_daily_limit: number | null; donated_total: number }
type AccessApp = { id: string; status: string; reason_category: string; created_at: string; decision_note: string | null }

const zar = (minor: number) => 'R' + (minor / 100).toLocaleString('en-ZA', { minimumFractionDigits: minor % 100 ? 2 : 0 })
const audienceFor = (role: string) => role === 'parent_guardian' ? 'parent_guardian' : role === 'educator' ? 'educator' : role === 'institution' ? 'institution' : 'learner'
const date = (s: string | null) => s ? new Date(s).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }) : ''
const REASONS: [string, string][] = [['cannot_afford', 'My family cannot afford a paid plan'], ['school_referral', 'My school or teacher referred me'], ['ngo_referral', 'A community organisation referred me'], ['other', 'Another reason']]

export default function PlansWorkspace({ role, onNotice }: { role: string; onNotice: (s: string) => void }) {
  const audience = audienceFor(role)
  const [plans, setPlans] = useState<Plan[]>([]), [pf, setPf] = useState<PlanFeature[]>([]), [features, setFeatures] = useState<Feature[]>([])
  const [ents, setEnts] = useState<Record<string, Ent>>({}), [subs, setSubs] = useState<Sub[]>([]), [loading, setLoading] = useState(true), [busy, setBusy] = useState('')
  const [bank, setBank] = useState<Bank[]>([]), [apps, setApps] = useState<AccessApp[]>([]), [yearly, setYearly] = useState(false)
  const [reason, setReason] = useState('cannot_afford'), [statement, setStatement] = useState(''), [referrer, setReferrer] = useState(''), [applyOpen, setApplyOpen] = useState(false)

  async function load() {
    if (!supabase) return; setLoading(true)
    const [p, f, x, e, s, b, a] = await Promise.all([
      supabase.from('subscription_plans').select('code,audience,tier,name,description,billing_interval,amount_minor,self_serve,is_default_free,sort_order,highlights,covers_linked_learner_plan,max_linked_learners').eq('audience', audience).order('sort_order'),
      supabase.from('plan_features').select('plan_code,feature_code,usage_limit,limit_period'),
      supabase.from('platform_features').select('code,name'),
      supabase.rpc('my_entitlements'),
      supabase.from('billing_subscriptions').select('id,plan_code,provider,status,current_period_end,cancel_at_period_end').in('status', ['active', 'past_due', 'cancelled', 'pending']).order('created_at', { ascending: false }),
      supabase.rpc('my_credit_bank'),
      audience === 'learner' ? supabase.from('access_applications').select('id,status,reason_category,created_at,decision_note').order('created_at', { ascending: false }).limit(3) : Promise.resolve({ data: [] as AccessApp[], error: null })])
    if (p.error || f.error || x.error) onNotice('Plans could not be loaded. Please try again.')
    setPlans((p.data ?? []) as Plan[]); setPf((f.data ?? []) as PlanFeature[]); setFeatures((x.data ?? []) as Feature[])
    setEnts(((e.data as any)?.features ?? {}) as Record<string, Ent>); setSubs((s.data ?? []) as Sub[])
    setBank((((b as any).data?.features ?? []) as Bank[])); setApps(((a as any).data ?? []) as AccessApp[]); setLoading(false)
  }
  useEffect(() => { void load() }, [audience])
  useEffect(() => { const q = new URLSearchParams(location.search); if (q.get('subscription') === 'return') onNotice('Thank you. Your plan activates as soon as PayFast confirms the payment, usually within a minute.'); if (q.get('subscription') === 'cancel') onNotice('Checkout was cancelled. You have not been charged.') }, [])

  const name = (code: string) => features.find(f => f.code === code)?.name ?? code
  const current = subs.find(s => plans.some(p => p.code === s.plan_code) && s.status !== 'pending' && (!s.current_period_end || new Date(s.current_period_end) > new Date()))
  const accessPlan = plans.find(p => p.tier === 'access')
  const hasAnnual = plans.some(p => p.billing_interval === 'year' && p.amount_minor > 0)
  // One card per tier: free/quoted plans always, paid plans in the chosen billing interval.
  const cards = useMemo(() => plans.filter(p => p.tier !== 'access').filter(p => {
    if (p.amount_minor === 0) return true
    const sibling = plans.some(o => o.tier === p.tier && o.code !== p.code && o.amount_minor > 0 && o.billing_interval !== p.billing_interval)
    return !sibling || (yearly ? p.billing_interval === 'year' : p.billing_interval === 'month')
  }), [plans, yearly])
  const monthlyOf = (p: Plan) => plans.find(o => o.tier === p.tier && o.billing_interval === 'month' && o.amount_minor > 0)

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
  async function donate(b: Bank) {
    if (!supabase) return
    const raw = prompt(`How many of your ${b.banked} banked credits would you like to give to the community pool? Learners on the free plan use the pool when they run out.`, String(Math.min(5, b.banked)))
    const qty = Number(raw); if (!raw || !Number.isInteger(qty) || qty < 1) return
    setBusy('donate-' + b.feature)
    const { data, error } = await supabase.rpc('donate_banked_credits', { p_feature_code: b.feature, p_quantity: qty })
    setBusy('')
    if (error || !(data as any)?.donated) { onNotice((data as any)?.reason === 'not_enough_banked' ? 'You do not have that many banked credits.' : 'The donation could not be made.'); return }
    onNotice(`Thank you. You gave ${(data as any).donated} credits to learners who need them.`); await load()
  }
  async function applyForAccess(event: React.FormEvent) {
    event.preventDefault(); if (!supabase) return; setBusy('access')
    const { data, error } = await supabase.rpc('apply_for_learnora_access', { p_reason_category: reason, p_statement: statement || null, p_referrer_name: referrer || null })
    setBusy('')
    if (error) { onNotice('Your application could not be sent. Please try again.'); return }
    const r = (data as any)?.result
    onNotice(r === 'submitted' ? 'Application sent. We will let you know the outcome here.' : r === 'already_pending' ? 'You already have an application waiting for review.' : 'You already have Learnora Access.')
    setApplyOpen(false); setStatement(''); setReferrer(''); await load()
  }

  const metered = Object.entries(ents).filter(([code, e]) => e.allowed && e.limit !== null && pf.some(x => x.feature_code === code && plans.some(p => p.code === x.plan_code)))
  const pendingApp = apps.find(a => a.status === 'pending')
  const lastDecision = apps.find(a => a.status === 'approved' || a.status === 'declined')
  const onAccess = current?.provider === 'learnora_access'

  return <section className="plans-workspace">
    <header className="plans-intro"><p className="eyebrow">PLANS & USAGE · SOUTH AFRICAN RAND</p><h1>Learn on your terms.</h1><p>Lessons, assessments and live classes stay free. Plans add more AI help, exam preparation and deeper insight. Anything you have bought stays yours, and you can cancel any time.</p></header>
    {loading ? <p className="discover-empty"><LoaderCircle size={16} /> Loading plans…</p> : <>
      {(metered.length > 0 || bank.length > 0) && <div className="plans-meters">
        {metered.length > 0 && <div className="plans-usage" aria-label="Your usage"><h2><Gauge size={17} /> Today's allowance</h2>{metered.map(([code, e]) => { const pct = e.limit ? Math.min(100, Math.round(((e.used ?? 0) / e.limit) * 100)) : 0; return <div key={code} className="usage-row"><span>{name(code)}</span><div className="usage-bar" role="meter" aria-valuemin={0} aria-valuemax={e.limit ?? 0} aria-valuenow={e.used ?? 0} aria-label={name(code)}><i style={{ width: pct + '%' }} /></div><small>{e.used} of {e.limit} {e.period === 'month' ? 'this month' : 'today'}</small></div> })}</div>}
        {bank.some(b => b.bank_cap) && <div className="plans-bank" aria-label="Credit bank"><h2><PiggyBank size={17} /> Credit bank</h2><p className="bank-explain">Whatever you do not use today is saved for later, up to your plan's limit. Each day's saved credits last {bank.find(b => b.bank_expiry_days)?.bank_expiry_days ?? 30} days.</p>
          {bank.filter(b => b.bank_cap).map(b => <div key={b.feature} className="bank-row"><div><strong>{b.banked}</strong><span>of {b.bank_cap} banked · {b.name}</span>{b.expiring_within_7_days > 0 && <small>{b.expiring_within_7_days} expire within 7 days{b.next_expiry ? ` (next on ${date(b.next_expiry)})` : ''}</small>}</div>
            {b.pool_balance !== null && b.banked > 0 && <button className="text-button" disabled={busy === 'donate-' + b.feature} onClick={() => void donate(b)}><HandHeart size={14} /> Give to a learner</button>}</div>)}
          {bank.some(b => b.pool_balance !== null) && <p className="bank-pool"><HandHeart size={14} /> Community pool: {bank.filter(b => b.pool_balance !== null).map(b => `${b.pool_balance} ${b.name.toLowerCase()} credits`).join(' · ')}. {bank.some(b => b.pool_daily_limit) ? `When your allowance and bank run out, you can use up to ${bank.find(b => b.pool_daily_limit)?.pool_daily_limit} a day from the pool.` : 'Free learners use these when they run out.'}</p>}
        </div>}
      </div>}
      {current && <div className="plans-current"><CreditCard size={17} /><div><strong>{plans.find(p => p.code === current.plan_code)?.name}</strong><small>{onAccess ? `Learnora Access · active until ${current.current_period_end ? new Date(current.current_period_end).toLocaleDateString('en-ZA') : ''}` : current.status === 'cancelled' || current.cancel_at_period_end ? `Cancelled · active until ${current.current_period_end ? new Date(current.current_period_end).toLocaleDateString('en-ZA') : 'period end'}` : `Renews ${current.current_period_end ? new Date(current.current_period_end).toLocaleDateString('en-ZA') : ''}`}</small></div>{current.status !== 'cancelled' && current.provider === 'payfast' && <button className="text-button" disabled={busy === current.id} onClick={() => void cancel(current)}>Cancel subscription</button>}</div>}
      {hasAnnual && <div className="billing-toggle" role="radiogroup" aria-label="Billing period"><button role="radio" aria-checked={!yearly} className={!yearly ? 'selected' : ''} onClick={() => setYearly(false)}>Monthly</button><button role="radio" aria-checked={yearly} className={yearly ? 'selected' : ''} onClick={() => setYearly(true)}>Yearly <em>2 months free</em></button></div>}
      <div className="plans-grid">{cards.map(p => { const own = pf.filter(x => x.plan_code === p.code); const isCurrent = current ? current.plan_code === p.code : p.is_default_free; const m = monthlyOf(p); const featured = p.tier === 'plus' || p.tier === 'family' || p.tier === 'professional'; return <article key={p.code} className={'plan-card' + (isCurrent ? ' current' : '') + (featured ? ' featured' : '')}>
        {featured && <span className="plan-flag"><Sparkles size={12} /> Most chosen</span>}
        <p className="eyebrow">{p.tier.replace('_', ' ').toUpperCase()}</p><h2>{p.name.replace(' (annual)', '')}</h2>
        <p className="plan-price">{p.amount_minor > 0 ? <><strong>{zar(p.amount_minor)}</strong><span>/{p.billing_interval === 'year' ? 'year' : 'month'}</span>{p.billing_interval === 'year' && m && <small>≈ {zar(Math.round(p.amount_minor / 12))} a month</small>}</> : p.is_default_free ? <strong>Free</strong> : <strong>Contact us</strong>}</p>
        <p className="plan-desc">{p.description}</p>
        <ul>{(p.highlights?.length ? p.highlights : own.map(x => name(x.feature_code) + (x.usage_limit !== null ? ` · ${x.usage_limit} per ${x.limit_period}` : ''))).map(h => <li key={h}><Check size={13} />{h}</li>)}</ul>
        {isCurrent ? <span className="plan-badge">Your plan</span> : p.amount_minor > 0 && p.self_serve && !current ? <button className="button button-dark" disabled={busy === p.code} onClick={() => void subscribe(p)}>{busy === p.code ? 'Opening PayFast…' : 'Choose plan'}</button> : !p.self_serve && !p.is_default_free ? <span className="plan-badge">Quoted on request</span> : null}
      </article> })}</div>
      {audience === 'learner' && accessPlan && <div className="access-panel">
        <div><p className="eyebrow">LEARNORA ACCESS</p><h2>No learner gets left behind.</h2><p>If paying is not possible for you right now, apply for Learnora Access: everything in Learner Plus, free for 12 months. You do not need to send payslips or bank statements. A real person reviews every application.</p></div>
        {onAccess ? <span className="plan-badge">You have Learnora Access</span>
          : pendingApp ? <p className="access-status">Your application from {date(pendingApp.created_at)} is waiting for review.</p>
          : applyOpen ? <form className="access-form" onSubmit={applyForAccess}><fieldset><legend>Why are you applying?</legend>{REASONS.map(([v, l]) => <label key={v} className="radio-row"><input type="radio" name="access-reason" value={v} checked={reason === v} onChange={() => setReason(v)} />{l}</label>)}</fieldset>
              <label>Anything you would like us to know (optional)<textarea maxLength={1000} value={statement} onChange={e => setStatement(e.target.value)} rows={3} /></label>
              {(reason === 'school_referral' || reason === 'ngo_referral') && <label>Who referred you? (optional)<input maxLength={160} value={referrer} onChange={e => setReferrer(e.target.value)} /></label>}
              <div className="access-actions"><button className="button button-dark" disabled={busy === 'access'}>{busy === 'access' ? 'Sending…' : 'Send application'}</button><button type="button" className="text-button" onClick={() => setApplyOpen(false)}>Not now</button></div></form>
          : <div className="access-actions">{lastDecision?.status === 'declined' && <p className="access-status">Your last application was not approved{lastDecision.decision_note ? `: ${lastDecision.decision_note}` : '.'} You are welcome to apply again.</p>}<button className="button" onClick={() => setApplyOpen(true)}>Apply for Learnora Access</button></div>}
      </div>}
      {audience === 'parent_guardian' && <p className="form-hint">Family plans include a learner plan for your linked children once each link has been verified. Children keep everything they have earned if the plan ends.</p>}
      {audience === 'educator' && <p className="form-hint">Every educator plan can sell courses. Learnora's commission falls as your plan rises: 20% on Starter, 10% on Professional and 5% on Academy (proposed; shown at checkout before any sale).</p>}
      <p className="form-hint">Payments are processed by PayFast. Learnora never sees or stores your card details. Launch pricing is reviewed regularly; subscribers are told about any change in advance.</p>
    </>}
  </section>
}
