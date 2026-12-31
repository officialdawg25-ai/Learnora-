// Practicals set by a teacher (PhysicsLab, chemistry, applied science, Grades 4 to 9).
//
//   start  → registers the learner's attempt and returns the seed. For an assessment the server chooses the seed, so
//            each learner has their own values and cannot prepare them in advance.
//   submit → repeats the learner's actions with the same engine and stores what that shows. The device's own marks
//            are never used. Handing in twice is safe: the second time returns what is already stored.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.58.0";
// @ts-types="../_shared/science/engine.d.ts"
import { MAX_ACTIONS, checkScience, engineOf } from "../_shared/science/engine.js";
import { cleanPlan, isSeed, mayRegisterLate, openNow } from "./clean.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return json(401, { error: "Sign in first." });
  const url = Deno.env.get("SUPABASE_URL") ?? "", anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "", service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !anon || !service) return json(503, { error: "The checking service is not set up." });
  const { data: { user }, error: authError } = await createClient(url, anon, { global: { headers: { Authorization: auth } } }).auth.getUser();
  if (authError || !user) return json(401, { error: "Sign in again." });
  const admin = createClient(url, service);
  const raw = await req.text(); if (raw.length > 3 * 1024 * 1024) return json(413, { error: "This work is too large to send." });
  // deno-lint-ignore no-explicit-any
  let body: any; try { body = JSON.parse(raw); } catch { return json(400, { error: "The request could not be read." }); }
  const clientId = String(body?.client_attempt_id ?? ""), assignmentId = String(body?.assignment_id ?? ""), now = Date.now();
  if (!UUID.test(clientId) || !UUID.test(assignmentId)) return json(400, { error: "The attempt or assignment is not valid." });
  if (body.action !== "start" && body.action !== "submit") return json(400, { error: "Unknown action." });

  const { data: a } = await admin.from("science_assignments").select("id,class_id,experiment_id,mode,opens_at,closes_at").eq("id", assignmentId).maybeSingle();
  if (!a) return json(404, { error: "This practical is no longer set." });
  const { data: member } = await admin.from("class_memberships").select("id").eq("class_id", a.class_id).eq("user_id", user.id).eq("role", "learner").eq("status", "active").maybeSingle();
  if (!member) return json(403, { error: "You are not in this class." });
  const engine = engineOf(a.experiment_id); if (!engine) return json(409, { error: "The checking service does not know this practical yet." });

  const find = () => admin.from("science_attempts").select("*").eq("client_attempt_id", clientId).maybeSingle();
  let { data: attempt } = await find();
  if (attempt && (attempt.learner_user_id !== user.id || attempt.assignment_id !== a.id)) return json(409, { error: "This attempt belongs to other work." });

  if (!attempt) {
    if (body.action === "start" ? !openNow(a, now) : !mayRegisterLate(a.mode, a, now)) return json(403, { error: now < Date.parse(a.opens_at) ? "This practical is not open yet." : "This practical has closed.", code: "closed" });
    const { data: mine } = await admin.from("science_attempts").select("id,client_attempt_id,seed,status").eq("assignment_id", a.id).eq("learner_user_id", user.id);
    if (a.mode === "assess" && mine?.some((m) => m.status !== "in_progress")) return json(409, { error: "You have already handed in this assessment.", code: "already_submitted" });
    const open = mine?.find((m) => m.status === "in_progress");
    if (open && body.action === "start") return json(200, { attempt_id: open.id, client_attempt_id: open.client_attempt_id, seed: Number(open.seed), status: open.status, resumed: true });
    if ((mine?.length ?? 0) >= 20) return json(429, { error: "You have reached the number of attempts for this practical." });
    let seed: number; if (a.mode !== "assess" && isSeed(body.seed)) seed = body.seed; else { if (body.action === "submit") return json(409, { error: "This assessment was not started on the server." }); const b = new Uint32Array(1); crypto.getRandomValues(b); seed = b[0]; }
    // Work done with no connection while an attempt is open on another device: the finished one replaces the open one.
    if (open) await admin.from("science_attempts").delete().eq("id", open.id).eq("status", "in_progress").is("actions", null);
    const { data: row, error } = await admin.from("science_attempts").insert({ client_attempt_id: clientId, assignment_id: a.id, learner_user_id: user.id, experiment_id: a.experiment_id, engine_version: engine, seed }).select("*").single();
    if (error) { const again = await find(); if (!again.data) return json(500, { error: "The attempt could not be saved. Try again." }); attempt = again.data; } else attempt = row;
  }
  if (body.action === "start") return json(200, { attempt_id: attempt.id, client_attempt_id: attempt.client_attempt_id, seed: Number(attempt.seed), status: attempt.status });

  const stored = (t: Record<string, unknown>) => json(200, { attempt_id: t.id, status: t.status, reason: t.unverified_reason ?? null, rubric: t.rubric ?? null, auto_awarded: t.auto_awarded, auto_max: t.auto_max, answer_ok: t.answer_ok, submitted_at: t.submitted_at });
  if (attempt.status !== "in_progress") return stored(attempt);
  const actions = body.actions; if (!Array.isArray(actions) || actions.length > MAX_ACTIONS) return json(400, { error: "The steps could not be read." });
  const answer = typeof body.answer === "number" && Number.isFinite(body.answer) ? body.answer : null;
  const r = checkScience({ experimentId: a.experiment_id, seed: Number(attempt.seed), actions, answer, hash: typeof body.state_hash === "string" ? body.state_hash : null });
  const { data: saved, error } = await admin.from("science_attempts").update({
    actions, answer, plan: cleanPlan(body.plan), conclusion: typeof body.conclusion === "string" ? body.conclusion.slice(0, 20000) : "", hints: Math.min(500, Math.max(0, Math.trunc(Number(body.hints) || 0))), help_requested_at: null, last_seen_at: new Date().toISOString(), submitted_at: new Date().toISOString(),
    ...(r.ok ? { status: "verified", rubric: r.rubric, auto_awarded: r.awarded, auto_max: r.max, answer_ok: r.answerOk, readings: Math.min(5000, r.readings) } : { status: "unverified", unverified_reason: r.reason }),
  }).eq("id", attempt.id).eq("status", "in_progress").select("*").maybeSingle();
  if (error) return json(500, { error: "Your work could not be saved. It is still on this device. Try again." });
  if (!saved) { const again = await find(); return again.data ? stored(again.data) : json(500, { error: "Your work could not be saved. Try again." }); }
  return stored(saved);
});
