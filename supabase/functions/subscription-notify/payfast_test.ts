import { apiSignature, formSignature, frequencyFor, rand, verifyItnSignature } from "./payfast.ts";
import { createHash } from "node:crypto";
const assert = (c: boolean, m: string) => { if (!c) throw new Error(m) };
Deno.test("form signature matches PayFast's documented algorithm", () => {
  const p = new URLSearchParams(); p.set("merchant_id", "10000100"); p.set("merchant_key", "46f0cd694581a"); p.set("amount", "79.00"); p.set("item_name", "Learnora Plus & more"); p.set("name_first", "");
  const manual = createHash("md5").update("merchant_id=10000100&merchant_key=46f0cd694581a&amount=79.00&item_name=Learnora+Plus+%26+more&passphrase=jt7NOE43FZPn").digest("hex");
  assert(formSignature(p, "jt7NOE43FZPn") === manual, "empty fields skipped, spaces as +, passphrase appended");
});
Deno.test("ITN verification accepts a correctly signed body and rejects tampering", () => {
  const p = new URLSearchParams("m_payment_id=abc&pf_payment_id=1&payment_status=COMPLETE&amount_gross=79.00&merchant_id=10000100");
  p.set("signature", formSignature(p, "secret"));
  assert(verifyItnSignature(new URLSearchParams(p.toString()), "secret"), "valid");
  const tampered = new URLSearchParams(p.toString()); tampered.set("amount_gross", "1.00");
  assert(!verifyItnSignature(tampered, "secret"), "tampered amount");
  assert(!verifyItnSignature(new URLSearchParams(p.toString()), "other"), "wrong passphrase");
});
Deno.test("API signature sorts variables alphabetically", () => {
  const s = apiSignature({ version: "v1", "merchant-id": "1", timestamp: "2026-12-16T08:00:00+00:00" }, "pp");
  const manual = createHash("md5").update("merchant-id=1&passphrase=pp&timestamp=2026-12-16T08%3A00%3A00%2B00%3A00&version=v1").digest("hex");
  assert(s === manual, "sorted");
  assert(frequencyFor("month") === "3" && frequencyFor("year") === "6" && rand(7900) === "79.00", "helpers");
});
