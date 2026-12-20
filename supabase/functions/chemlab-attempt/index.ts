// ChemLab attempt verification.
//
//   start  → registers an attempt against the released content pack and returns the seed
//            (server-issued for assessed practicals, so results cannot be pre-computed).
//   submit → replays the learner's full action log with the same engine the device ran,
//            and stores only what the replay produced: measurements, results, automatic
//            marks and the report snapshot. The client's own numbers are never trusted.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.58.0";
import { PACK } from "../_shared/chemlab/content/pack.ts";
import { EXPERIMENTS } from "../_shared/chemlab/content/catalogue.ts";
import { ENGINE_VERSION, createLab, idealResults, packHash, stateHash, stepLab } from "../_shared/chemlab/engine/lab.ts";
import type { LabAction, LabState } from "../_shared/chemlab/engine/types.ts";
import { autoRubric, checkCalculations } from "../_shared/chemlab/learning/guide.ts";
import { verifyAttempt } from "./verify.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 4 * 1024 * 1024;
const SEGMENT = 200;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return json(401, { error: "Authentication required" });
  const url = Deno.env.get("SUPABASE_URL") ?? "", anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "", service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !anon || !service) return json(503, { error: "ChemLab verification is not configured" });
  const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } });
  const admin = createClient(url, service);
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json(401, { error: "Invalid session" });
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(413, { error: "Attempt too large" });
  // deno-lint-ignore no-explicit-any
  let body: any; try { body = JSON.parse(raw); } catch { return json(400, { error: "Invalid JSON" }); }

  const hash = packHash(PACK);
  const { data: release } = await admin.from("chemlab_content_releases").select("id,status,pack_version").eq("pack_hash", hash).in("status", ["pilot", "published"]).maybeSingle();
  if (!release) return json(409, { error: "This version of the ChemLab content has not been released for verified attempts yet. Your work is saved on this device.", code: "release_not_available", pack_hash: hash });

  if (body.action === "start") {
    const clientAttemptId = String(body.client_attempt_id ?? "");
    const experimentId = String(body.experiment_id ?? "");
    const assignmentId = body.assignment_id ? String(body.assignment_id) : null;
    if (!UUID.test(clientAttemptId)) return json(400, { error: "client_attempt_id must be a UUID" });
    if (!EXPERIMENTS[experimentId]) return json(400, { error: "Unknown experiment" });
    if (assignmentId && !UUID.test(assignmentId)) return json(400, { error: "Invalid assignment" });

    const { data: existing } = await admin.from("chemlab_attempts").select("id,seed,learner_user_id,status").eq("client_attempt_id", clientAttemptId).maybeSingle();
    if (existing) {
      if (existing.learner_user_id !== user.id) return json(409, { error: "Attempt id already in use" });
      return json(200, { attempt_id: existing.id, seed: existing.seed, status: existing.status, release_status: release.status });
    }

    let mode: "guided" | "explore" | "assessed" = EXPERIMENTS[experimentId].mode === "explore" ? "explore" : "guided";
    if (assignmentId) {
      const { data: a } = await admin.from("chemlab_practical_assignments").select("id,class_id,experiment_id,opens_at,closes_at,assessed").eq("id", assignmentId).maybeSingle();
      if (!a || a.experiment_id !== experimentId) return json(404, { error: "Assignment not found" });
      const { data: member } = await admin.from("class_memberships").select("id").eq("class_id", a.class_id).eq("user_id", user.id).eq("role", "learner").eq("status", "active").maybeSingle();
      if (!member) return json(403, { error: "You are not a member of this class" });
      const now = Date.now();
      if (now < Date.parse(a.opens_at) || now > Date.parse(a.closes_at)) return json(403, { error: "This practical is not open" });
      if (a.assessed) mode = "assessed";
    } else {
      const { data: ent } = await userClient.rpc("check_entitlement", { p_feature_code: "chemlab.access" });
      if (!ent?.allowed) return json(402, { error: "Verified ChemLab attempts are not included in your plan yet. Your work is saved on this device.", code: "not_entitled" });
    }
    let seed: number; let seedSource: "client" | "server";
    if (mode === "assessed" || !Number.isInteger(body.client_seed) || body.client_seed < 0 || body.client_seed > 4294967295) {
      const b = new Uint32Array(1); crypto.getRandomValues(b); seed = b[0]; seedSource = "server";
    } else { seed = body.client_seed; seedSource = "client"; }
    const { data: row, error } = await admin.from("chemlab_attempts").insert({
      client_attempt_id: clientAttemptId, learner_user_id: user.id, release_id: release.id, assignment_id: assignmentId,
      experiment_id: experimentId, engine_version: ENGINE_VERSION, seed, seed_source: seedSource, mode,
    }).select("id,seed").single();
    if (error) return json(500, { error: "Could not start the attempt" });
    return json(200, { attempt_id: row.id, seed: row.seed, mode, release_status: release.status });
  }

  if (body.action === "submit") {
    const attemptId = String(body.attempt_id ?? "");
    if (!UUID.test(attemptId)) return json(400, { error: "Invalid attempt" });
    const { data: attempt } = await admin.from("chemlab_attempts").select("*").eq("id", attemptId).maybeSingle();
    if (!attempt || attempt.learner_user_id !== user.id) return json(404, { error: "Attempt not found" });
    if (attempt.status !== "in_progress") return json(409, { error: "This attempt has already been submitted", status: attempt.status });
    if (attempt.release_id !== release.id) return json(409, { error: "This attempt used a different content release" });
    const actions = body.actions;
    if (!Array.isArray(actions) || actions.length > 20000) return json(400, { error: "Invalid action log" });

    const result = verifyAttempt({ pack: PACK, experimentId: attempt.experiment_id, seed: Number(attempt.seed), actions: actions as LabAction[], clientHash: typeof body.state_hash === "string" ? body.state_hash : null, calcs: body.calcs ?? {} }, { createLab, stepLab, stateHash, idealResults, checkCalculations, autoRubric, experiments: EXPERIMENTS });

    // Segments (idempotent by from_seq).
    const segments = [];
    for (let i = 0; i < actions.length; i += SEGMENT) {
      const chunk = actions.slice(i, i + SEGMENT);
      segments.push({ attempt_id: attemptId, from_seq: i + 1, to_seq: i + chunk.length, actions: chunk, state_hash: result.hashes[i + chunk.length - 1] ?? null, byte_size: JSON.stringify(chunk).length });
    }
    if (segments.length) { const { error } = await admin.from("chemlab_attempt_segments").upsert(segments, { onConflict: "attempt_id,from_seq" }); if (error) return json(500, { error: "Could not store the action log" }); }

    if (result.state) {
      const s: LabState = result.state;
      if (s.measurements.length) await admin.from("chemlab_measurements").upsert(s.measurements.map((m) => ({ attempt_id: attemptId, seq: m.seq, instrument_id: m.instrument, quantity: m.quantity, unit: m.unit, true_value: m.trueValue, displayed_value: m.displayedValue, effects: m.effects })), { onConflict: "attempt_id,seq,instrument_id" });
    }
    const conclusion = typeof body.conclusion === "string" ? body.conclusion.slice(0, 20000) : "";
    const { data: report } = await admin.from("chemlab_reports").upsert({ attempt_id: attemptId, version: 1, body: { calcs: result.learnerCalcs, conclusion, records: result.state?.records ?? [], observations: (result.state?.observations ?? []).filter((o) => o.author === "learner") } }, { onConflict: "attempt_id,version" }).select("id").single();
    if (report && result.rubric.length) {
      const marks = result.rubric.filter((r) => r.awarded !== null).map((r) => ({ report_id: report.id, criterion_id: r.id, awarded: r.awarded, max: r.marks, source: "auto", evidence: r.evidence.slice(0, 4000) }));
      if (marks.length) await admin.from("chemlab_report_marks").upsert(marks, { onConflict: "report_id,criterion_id,source" });
    }
    const hints = Array.isArray(body.hints) ? body.hints.slice(0, 200) : [];
    // deno-lint-ignore no-explicit-any
    const interventions = hints.filter((h: any) => typeof h?.code === "string" && /^[a-z0-9:_-]{1,80}$/.test(h.code) && Number.isInteger(h.level) && h.level >= 1 && h.level <= 6)
      // deno-lint-ignore no-explicit-any
      .map((h: any) => ({ attempt_id: attemptId, code: h.code, level: h.level, ai_used: false, resolved: !!h.resolved }));
    if (interventions.length) await admin.from("chemlab_interventions").insert(interventions);
    const maxHint = interventions.reduce((m: number, h: { level: number }) => Math.max(m, h.level), 0);

    const update = result.verified
      ? { status: "verified", verified_results: result.verifiedResults, final_state_hash: result.finalHash, verified_at: new Date().toISOString() }
      : { status: "unverified", unverified_reason: result.reason, final_state_hash: result.finalHash };
    const { error } = await admin.from("chemlab_attempts").update({ ...update, action_count: actions.length, max_hint_level: maxHint, submitted_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", attemptId).eq("status", "in_progress");
    if (error) return json(500, { error: "Could not record the result" });
    return json(200, { status: update.status, reason: result.verified ? null : result.reason, results: result.verified ? result.verifiedResults : null });
  }

  return json(400, { error: "Unsupported action" });
});
