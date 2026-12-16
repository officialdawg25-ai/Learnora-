// Starts (action "checkout") or cancels (action "cancel") a Learnora plan
// subscription through PayFast recurring billing. Sandbox only until
// production payment approval. Access is granted only by subscription-notify
// after a verified ITN, never by this function or a browser redirect.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.58.0";
import { apiSignature, formSignature, frequencyFor, PAYFAST_API, PAYFAST_PROCESS_URL, rand } from "./payfast.ts";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors });
const env = (k: string) => Deno.env.get(k) ?? "";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  const auth = req.headers.get("Authorization"); if (!auth?.startsWith("Bearer ")) return json(401, { error: "Sign in required" });
  const url = env("SUPABASE_URL"), anon = env("SUPABASE_ANON_KEY"), service = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return json(503, { error: "Subscriptions are not configured." });
  if ((env("PAYFAST_MODE") || "sandbox") !== "sandbox") return json(503, { error: "Only PayFast sandbox subscriptions are enabled until production payment approval." });
  const merchant = env("PAYFAST_MERCHANT_ID"), merchantKey = env("PAYFAST_MERCHANT_KEY"), passphrase = env("PAYFAST_PASSPHRASE");
  const returnUrl = env("PAYFAST_SUBSCRIPTION_RETURN_URL") || env("PAYFAST_RETURN_URL"), cancelUrl = env("PAYFAST_SUBSCRIPTION_CANCEL_URL") || env("PAYFAST_CANCEL_URL"), notifyUrl = env("PAYFAST_SUBSCRIPTION_NOTIFY_URL");
  if (!merchant || !merchantKey || !passphrase || !returnUrl || !cancelUrl || !notifyUrl) return json(503, { error: "Subscriptions open once PayFast is configured. Your current free plan remains available." });
  const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await userClient.auth.getUser(); if (authError || !user) return json(401, { error: "Invalid session" });
  let body: any; try { body = await req.json() } catch { return json(400, { error: "Invalid request body" }) }
  const action = body?.action === "cancel" ? "cancel" : "checkout";

  if (action === "cancel") {
    const id = String(body?.subscription_id ?? "");
    const { data: sub } = await admin.from("billing_subscriptions").select("id,user_id,status,provider_subscription_id,current_period_end").eq("id", id).maybeSingle();
    if (!sub || sub.user_id !== user.id) return json(404, { error: "Subscription not found" });
    if (!["active", "past_due", "pending"].includes(sub.status)) return json(409, { error: "This subscription is not active." });
    if (sub.provider_subscription_id) {
      // PayFast subscriptions API: stop future charges. testing=true targets the sandbox.
      const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");
      const headers: Record<string, string> = { "merchant-id": merchant, version: "v1", timestamp };
      const signature = apiSignature(headers, passphrase);
      const res = await fetch(`${PAYFAST_API}/subscriptions/${encodeURIComponent(sub.provider_subscription_id)}/cancel?testing=true`, { method: "PUT", headers: { ...headers, signature } });
      if (!res.ok) return json(502, { error: "PayFast did not confirm the cancellation. Nothing was changed; please try again." });
    }
    const { error } = await admin.rpc("mark_subscription_cancelled", { p_subscription_id: sub.id });
    if (error) return json(500, { error: "Cancellation could not be recorded." });
    return json(200, { cancelled: true, access_until: sub.current_period_end });
  }

  const planCode = String(body?.plan_code ?? "");
  const { data: plan } = await admin.from("subscription_plans").select("code,audience,name,billing_interval,amount_minor,currency,self_serve,active").eq("code", planCode).maybeSingle();
  if (!plan || !plan.active || !plan.self_serve || Number(plan.amount_minor) <= 0 || !plan.billing_interval || plan.currency !== "ZAR") return json(404, { error: "This plan is not available for online subscription." });
  const { data: role } = await admin.from("user_roles").select("role").eq("user_id", user.id).eq("role", plan.audience).eq("status", "active").maybeSingle();
  if (!role) return json(403, { error: "This plan is for a different type of Learnora account." });
  const { data: existing } = await admin.from("billing_subscriptions").select("id,plan_code,status,current_period_end,subscription_plans!inner(audience)").eq("user_id", user.id).eq("subscription_plans.audience", plan.audience).in("status", ["active", "past_due"]);
  if ((existing ?? []).some((s: any) => !s.current_period_end || new Date(s.current_period_end) > new Date())) return json(409, { error: "You already have an active subscription for this account type. Cancel it before choosing another plan." });

  let { data: sub } = await admin.from("billing_subscriptions").select("id,merchant_reference,amount_minor").eq("user_id", user.id).eq("plan_code", plan.code).eq("status", "pending").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!sub || Number(sub.amount_minor) !== Number(plan.amount_minor)) {
    const { data: created, error } = await admin.from("billing_subscriptions").insert({ user_id: user.id, plan_code: plan.code, provider: "payfast", status: "pending", amount_minor: plan.amount_minor, currency: "ZAR", merchant_reference: crypto.randomUUID() }).select("id,merchant_reference,amount_minor").single();
    if (error || !created) return json(500, { error: "The subscription could not be started." });
    sub = created;
  }
  const { data: profile } = await admin.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
  const ok = new URL(returnUrl); ok.searchParams.set("subscription", "return"); ok.searchParams.set("subscription_id", sub.id);
  const cancel = new URL(cancelUrl); cancel.searchParams.set("subscription", "cancel"); cancel.searchParams.set("subscription_id", sub.id);
  // Field order follows PayFast's documented attribute order (required for the signature).
  const p = new URLSearchParams();
  p.set("merchant_id", merchant); p.set("merchant_key", merchantKey);
  p.set("return_url", ok.toString()); p.set("cancel_url", cancel.toString()); p.set("notify_url", notifyUrl);
  if (profile?.display_name) p.set("name_first", String(profile.display_name).slice(0, 100));
  if (user.email) p.set("email_address", user.email);
  p.set("m_payment_id", sub.merchant_reference); p.set("amount", rand(Number(plan.amount_minor))); p.set("item_name", `Learnora ${plan.name}`.slice(0, 100));
  p.set("custom_str1", sub.id);
  p.set("subscription_type", "1"); p.set("recurring_amount", rand(Number(plan.amount_minor))); p.set("frequency", frequencyFor(plan.billing_interval)); p.set("cycles", "0");
  p.set("signature", formSignature(p, passphrase));
  return json(200, { subscription_id: sub.id, checkout_url: `${PAYFAST_PROCESS_URL}?${p.toString()}`, mode: "sandbox", amount_minor: plan.amount_minor, currency: "ZAR" });
});
