// PayFast ITN for Learnora plan subscriptions. Every notification is checked
// for signature, merchant, PayFast server validation and amount before the
// database is changed. Sandbox only until production payment approval.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.58.0";
import { createHash } from "node:crypto";
import { PAYFAST_VALIDATE_URL, verifyItnSignature } from "./payfast.ts";
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const env = (k: string) => Deno.env.get(k) ?? "";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  const url = env("SUPABASE_URL"), service = env("SUPABASE_SERVICE_ROLE_KEY"), merchant = env("PAYFAST_MERCHANT_ID"), passphrase = env("PAYFAST_PASSPHRASE");
  if (!url || !service || !merchant || !passphrase) return json(503, { error: "Subscription notifications are not configured." });
  if ((env("PAYFAST_MODE") || "sandbox") !== "sandbox") return json(503, { error: "Only sandbox notifications are enabled." });
  const raw = await req.text(); if (raw.length > 100_000) return json(413, { error: "Notification too large" });
  const params = new URLSearchParams(raw);
  if (!verifyItnSignature(params, passphrase)) return json(400, { error: "Invalid PayFast signature" });
  if (params.get("merchant_id") !== merchant) return json(400, { error: "Merchant mismatch" });
  const reference = params.get("m_payment_id") ?? "", pfPaymentId = params.get("pf_payment_id") ?? "", token = params.get("token") || null, status = params.get("payment_status") ?? "";
  if (!reference || !pfPaymentId) return json(400, { error: "Missing payment references" });
  const validation = await fetch(PAYFAST_VALIDATE_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: raw });
  if (!validation.ok || (await validation.text()).trim() !== "VALID") return json(400, { error: "PayFast server validation failed" });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: sub } = await admin.from("billing_subscriptions").select("id").eq("merchant_reference", reference).maybeSingle();
  if (!sub) return json(404, { error: "Subscription reference not found" });
  if (status === "CANCELLED") {
    const { error } = await admin.rpc("mark_subscription_cancelled", { p_subscription_id: sub.id });
    return error ? json(500, { error: "Cancellation could not be recorded. PayFast may retry." }) : json(200, { received: true, result: "cancelled" });
  }
  if (status !== "COMPLETE") return json(200, { received: true, processed: false, status });
  const gross = Math.round(Number(params.get("amount_gross")) * 100);
  if (!Number.isSafeInteger(gross) || gross <= 0) return json(400, { error: "Invalid amount" });
  const { data, error } = await admin.rpc("process_verified_subscription_payment", { p_merchant_reference: reference, p_provider_reference: pfPaymentId, p_token: token, p_amount_minor: gross, p_payload_hash: createHash("sha256").update(raw).digest("hex") });
  if (error) return json(500, { error: "Verified notification could not be posted. PayFast may retry." });
  if (data?.result === "amount_mismatch" || data?.result === "token_mismatch") return json(400, { error: data.result });
  return json(200, { received: true, result: data?.result });
});
