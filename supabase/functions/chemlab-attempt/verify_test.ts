import { PACK } from "../_shared/chemlab/content/pack.ts";
import { EXPERIMENTS } from "../_shared/chemlab/content/catalogue.ts";
import { createLab, idealResults, replay, stateHash, stepLab } from "../_shared/chemlab/engine/lab.ts";
import type { LabAction } from "../_shared/chemlab/engine/types.ts";
import { autoRubric, checkCalculations } from "../_shared/chemlab/learning/guide.ts";
import { verifyAttempt } from "./verify.ts";

const deps = { createLab, stepLab, stateHash, idealResults, checkCalculations, autoRubric, experiments: EXPERIMENTS };
const ACTIONS: LabAction[] = [
  { type: "wear", ppe: "goggles" },
  { type: "take", instance: "stand-1" }, { type: "put", slot: "B1" },
  { type: "take", instance: "clamp-1" }, { type: "attach", target: "stand-1" },
  { type: "take", instance: "burette-1" }, { type: "attach", target: "clamp-1" },
  { type: "take", instance: "bottle-naoh" }, { type: "put", slot: "B5" },
  { type: "rinse", vessel: "burette-1", with: "bottle-naoh" },
  { type: "record", key: "titre-1-initial", value: 0.5 },
];

function assert(cond: unknown, msg: string) { if (!cond) throw new Error(msg); }

Deno.test("server replay matches the device and verifies", () => {
  const device = replay(PACK, "CL-01", 4242, ACTIONS).state;
  const out = verifyAttempt({ pack: PACK, experimentId: "CL-01", seed: 4242, actions: ACTIONS, clientHash: stateHash(device), calcs: { "mean-titre": 20.1 } }, deps);
  assert(out.verified, "should verify: " + out.reason);
  assert(out.finalHash === stateHash(device), "same hash");
  assert(out.hashes.length === ACTIONS.length, "one hash per action");
});

Deno.test("a different seed or edited log is rejected", () => {
  const device = replay(PACK, "CL-01", 4242, ACTIONS).state;
  const tampered = [...ACTIONS.slice(0, -1), { type: "record", key: "titre-1-initial", value: 0.0 } as LabAction];
  const out = verifyAttempt({ pack: PACK, experimentId: "CL-01", seed: 4242, actions: tampered, clientHash: stateHash(device), calcs: {} }, deps);
  assert(!out.verified && /does not match/.test(out.reason ?? ""), "tampering detected");
  const out2 = verifyAttempt({ pack: PACK, experimentId: "CL-01", seed: 4243, actions: ACTIONS, clientHash: stateHash(device), calcs: {} }, deps);
  assert(!out2.verified, "seed change detected");
});

Deno.test("malformed actions and junk calcs are handled", () => {
  const out = verifyAttempt({ pack: PACK, experimentId: "CL-01", seed: 1, actions: [null as unknown as LabAction], clientHash: null, calcs: { "c-naoh": "drop table", "x": 1, "BAD KEY": 2 } }, deps);
  assert(!out.verified && /malformed/.test(out.reason ?? ""), "malformed rejected");
  assert(out.learnerCalcs["c-naoh"] === null && out.learnerCalcs["x"] === 1 && !("BAD KEY" in out.learnerCalcs), "calcs sanitised");
});
