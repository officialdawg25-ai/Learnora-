// Pure verification step, separated from the HTTP handler so it can be unit-tested.
import type { Pack, IdealResults } from "../_shared/chemlab/engine/lab.ts";
import type { LabAction, LabState } from "../_shared/chemlab/engine/types.ts";
import type { CalcCheck, RubricResult } from "../_shared/chemlab/learning/guide.ts";

export interface VerifyInput { pack: Pack; experimentId: string; seed: number; actions: LabAction[]; clientHash: string | null; calcs: Record<string, unknown> }
export interface VerifyDeps {
  createLab: (p: Pack, e: string, seed: number) => LabState;
  stepLab: (p: Pack, s: LabState, a: LabAction) => { state: LabState };
  stateHash: (s: LabState) => string;
  idealResults: (p: Pack, s: LabState) => IdealResults;
  checkCalculations: (e: string, s: LabState, learner: Record<string, number | null>) => CalcCheck[];
  autoRubric: (p: Pack, s: LabState, rubric: { id: string; description: string; marks: number }[], calcs: CalcCheck[]) => RubricResult[];
  experiments: Record<string, { rubric: { id: string; description: string; marks: number }[] }>;
}
export interface VerifyOutput {
  verified: boolean; reason: string | null; state: LabState | null; hashes: string[]; finalHash: string | null;
  learnerCalcs: Record<string, number | null>; rubric: RubricResult[]; verifiedResults: Record<string, unknown> | null;
}

export function verifyAttempt(input: VerifyInput, d: VerifyDeps): VerifyOutput {
  const learnerCalcs: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(input.calcs ?? {}).slice(0, 20)) {
    if (/^[a-z0-9-]{1,40}$/.test(k)) learnerCalcs[k] = typeof v === "number" && Number.isFinite(v) ? v : null;
  }
  const fail = (reason: string, state: LabState | null = null, hashes: string[] = []): VerifyOutput =>
    ({ verified: false, reason, state, hashes, finalHash: state ? d.stateHash(state) : null, learnerCalcs, rubric: [], verifiedResults: null });

  let state: LabState;
  try { state = d.createLab(input.pack, input.experimentId, input.seed); } catch { return fail("The experiment could not be created on the server."); }
  const hashes: string[] = [];
  for (let i = 0; i < input.actions.length; i++) {
    const a = input.actions[i];
    if (!a || typeof a !== "object" || typeof (a as { type?: unknown }).type !== "string") return fail(`Action ${i + 1} is malformed.`, state, hashes);
    try { state = d.stepLab(input.pack, state, a).state; } catch { return fail(`Action ${i + 1} could not be replayed.`, state, hashes); }
    hashes.push(d.stateHash(state));
  }
  const finalHash = d.stateHash(state);
  if (input.clientHash !== null && input.clientHash !== finalHash) {
    return { ...fail("The replayed result does not match the device's result (different app version or altered data).", state, hashes), finalHash };
  }
  const checks = d.checkCalculations(input.experimentId, state, learnerCalcs);
  const rubric = d.autoRubric(input.pack, state, d.experiments[input.experimentId]?.rubric ?? [], checks);
  const ideal = d.idealResults(input.pack, state);
  const verifiedResults = {
    learner: learnerCalcs,
    checks: checks.map((c) => ({ field: c.field, expected: c.expected, ok: c.ok })),
    ideal: ideal.values,
    hazards: state.log.flatMap((e) => e.events).filter((e) => e.kind === "hazard").map((e) => ({ scenario: (e as { scenario: string }).scenario })),
    measurements: state.measurements.length,
    actions: input.actions.length,
  };
  return { verified: true, reason: null, state, hashes, finalHash, learnerCalcs, rubric, verifiedResults };
}
