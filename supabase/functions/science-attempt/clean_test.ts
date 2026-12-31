import { assertEquals } from "jsr:@std/assert@1";
import { cleanPlan, isSeed, mayRegisterLate, openNow } from "./clean.ts";
import { SCIENCE_IDS, checkScience, engineOf } from "../_shared/science/engine.js";

const a = { opens_at: "2027-01-01T08:00:00Z", closes_at: "2027-01-08T08:00:00Z" }, at = (s: string) => Date.parse(s);
Deno.test("a practical opens and closes", () => { assertEquals(openNow(a, at("2027-01-01T07:59:00Z")), false); assertEquals(openNow(a, at("2027-01-03T00:00:00Z")), true); assertEquals(openNow(a, at("2027-01-08T08:01:00Z")), false); });
Deno.test("offline work may be registered late, an assessment may not", () => { const t = at("2027-01-10T00:00:00Z"); assertEquals(mayRegisterLate("guided", a, t), true); assertEquals(mayRegisterLate("assess", a, t), false); assertEquals(mayRegisterLate("guided", a, at("2027-02-10T00:00:00Z")), false); assertEquals(mayRegisterLate("investigate", a, at("2026-12-30T00:00:00Z")), false); });
Deno.test("a plan keeps only known fields within their limits", () => { const p = cleanPlan({ question: "q".repeat(5000), extra: 1, controlled: ["a", 2, "b"] })!; assertEquals((p.question as string).length, 600); assertEquals(p.controlled, ["a", "b"]); assertEquals("extra" in p, false); assertEquals(cleanPlan([1]), null); });
Deno.test("seeds are 32-bit whole numbers", () => { assertEquals([0, 4294967295, 4294967296, -1, 1.5, "3"].map(isSeed), [true, true, false, false, false, false]); });
Deno.test("the bundled engine runs here for every practical", () => { for (const id of SCIENCE_IDS) { const r = checkScience({ experimentId: id, seed: 7, actions: [], answer: null, hash: null }); if (!r.ok) throw new Error(`${id}: ${r.reason}`); if (!engineOf(id)) throw new Error(id); } });
Deno.test("altered work is refused, not marked", () => { assertEquals(checkScience({ experimentId: "PL-05", seed: 7, actions: [], answer: null, hash: "0".repeat(16) }).ok, false); assertEquals(checkScience({ experimentId: "PL-05", seed: 7, actions: [null], answer: null, hash: null }).ok, false); assertEquals(checkScience({ experimentId: "XX-05", seed: 7, actions: [], answer: null, hash: null }).ok, false); });
