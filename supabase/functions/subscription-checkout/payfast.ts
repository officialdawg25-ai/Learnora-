// PayFast helpers shared by the subscription functions (kept identical in
// subscription-checkout/ and subscription-notify/; CI checks they match).
import { createHash, timingSafeEqual } from "node:crypto";
export const PAYFAST_PROCESS_URL = "https://sandbox.payfast.co.za/eng/process";
export const PAYFAST_VALIDATE_URL = "https://sandbox.payfast.co.za/eng/query/validate";
export const PAYFAST_API = "https://api.payfast.co.za";
const enc = (v: string) => encodeURIComponent(v.trim()).replace(/%20/g, "+");
/** Checkout / ITN signature: fields in the order given (PayFast's documented order), empty values skipped. */
export function formSignature(params: URLSearchParams, passphrase: string) {
  const parts: string[] = [];
  for (const [k, v] of params.entries()) if (k !== "signature" && v.trim() !== "") parts.push(`${k}=${enc(v)}`);
  if (passphrase) parts.push(`passphrase=${enc(passphrase)}`);
  return createHash("md5").update(parts.join("&")).digest("hex");
}
/** Signature check for an incoming ITN, which is signed over the fields in the order received. */
export function verifyItnSignature(params: URLSearchParams, passphrase: string) {
  const received = params.get("signature") ?? "";
  const parts: string[] = [];
  for (const [k, v] of params.entries()) if (k !== "signature") parts.push(`${k}=${enc(v)}`);
  if (passphrase) parts.push(`passphrase=${enc(passphrase)}`);
  const expected = createHash("md5").update(parts.join("&")).digest("hex");
  const a = new TextEncoder().encode(received), b = new TextEncoder().encode(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
/** API signature: header and body variables plus passphrase, sorted alphabetically. */
export function apiSignature(vars: Record<string, string>, passphrase: string) {
  const all: Record<string, string> = { ...vars };
  if (passphrase) all.passphrase = passphrase;
  return createHash("md5").update(Object.keys(all).sort().map(k => `${k}=${enc(all[k])}`).join("&")).digest("hex");
}
/** PayFast frequency codes: 3 = monthly, 6 = annually. */
export const frequencyFor = (interval: string | null) => interval === "year" ? "6" : "3";
export const rand = (minor: number) => (minor / 100).toFixed(2);
