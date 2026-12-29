# Learnora provider configuration and operational gates

This document records server-side configuration required by the deployed Edge Functions. Never put provider secrets in Vite environment variables or browser code.

## Supabase Edge Function secrets

Configure secrets through the Supabase project secret manager. Do not commit values.

### Shared runtime
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server-only, never expose to the browser.

### Learnora AI
- `LEARNORA_AI_PROVIDER`: defaults to `workers_ai` (Cloudflare Workers AI, the chosen provider). `openai`, `openai_compatible`, `anthropic` and `gemini` remain available.
- `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_API_TOKEN`: required for `workers_ai`. The token needs only the "Workers AI: Read" permission.
- `LEARNORA_AI_MODEL`: optional; for `workers_ai` it defaults to `@cf/meta/llama-3.3-70b-instruct-fp8-fast`
- `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY`, or `GEMINI_API_KEY` as appropriate
- `LEARNORA_AI_DAILY_TOKEN_LIMIT`: optional; the most input and output tokens all learners together may use in a day (UTC). At the limit the AI pauses until tomorrow and nobody's allowance is used. Needs migration `20261228170000`. Not set means no platform-wide limit.
- `LEARNORA_AI_FALLBACK_PROVIDER` and `LEARNORA_AI_FALLBACK_MODEL`: optional second provider, tried when the first fails or says nothing. Its key must be set too. Learners' questions then go to a second company, so complete the privacy review first.
- `LEARNORA_AI_BASE_URL`: optional OpenAI-compatible API base URL; defaults to OpenAI's API.
- `LEARNORA_CHILD_AI_CONSENT_VERSION`: exact, legally approved consent version required before an under-18 or unknown-age account can use Learnora Tutor. Leave unset until South African legal/safeguarding review is complete. When set, the learner must also have an active guardian relationship with the same consent version and the `ai_tutor` consent scope.

Every AI request first consumes the caller's plan entitlement: `ai.tutor.message`, `ai.practice.generate`, `ai.study_plan.generate` or `ai.teacher.assistant`. Over the limit, the request returns 402 with upgrade options. If the provider then fails, the usage is released. Only the question, the selected curriculum context and the learner's age band are sent to the provider. Names, email addresses and identifiers are not sent.

AI is unavailable until one provider and model are configured. The function returns a clear 503 response rather than silently substituting a fake answer. The AI gateway currently supports tutor and teacher capabilities, scoped full-text retrieval, user-owned conversations and a basic per-user request limit. Unknown-age accounts are treated as minors. Under-18 Tutor access is denied unless the approved consent version and active guardian scope are present; the current guardian request UI does not yet request `ai_tutor`, so child AI remains blocked. Teacher Intelligence requires an adult account with verified educator status. The gateway does not yet have a validated CAPS corpus, model evaluation benchmark or measured provider pricing.

### LiveKit (live classroom)
- `LIVEKIT_URL`: the LiveKit Cloud project URL (`wss://<project>.livekit.cloud`).
- `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`: a LiveKit Cloud API key pair. Server only.
- In LiveKit Cloud → Settings → Webhooks, add `https://gkloowmlfxfrwcxggnzl.supabase.co/functions/v1/livekit-webhook` signed with the same API key. The webhook checks the signed JWT and the body SHA-256, then records the join and leave events used for attendance.

Until these are set, `livekit-token` returns 503 and the classroom shows a clear "not configured" message.

### PayFast subscriptions (sandbox only)
- Reuses `PAYFAST_MERCHANT_ID` and `PAYFAST_PASSPHRASE`, and also requires `PAYFAST_MERCHANT_KEY`, because PayFast subscription checkouts must include it. The key is sent only in the server-built redirect form, never through the browser bundle.
- `PAYFAST_SUBSCRIPTION_NOTIFY_URL`: `https://gkloowmlfxfrwcxggnzl.supabase.co/functions/v1/subscription-notify`
- `PAYFAST_SUBSCRIPTION_RETURN_URL` and `PAYFAST_SUBSCRIPTION_CANCEL_URL`: the app URL with `?subscription=return` or `?subscription=cancel`. If unset, the function falls back to `PAYFAST_RETURN_URL` and `PAYFAST_CANCEL_URL`.
- Each ITN is checked: signature, merchant ID, PayFast server validation, exact amount and token. It is then applied once (idempotent on the PayFast payment ID). A renewal extends the period from the current period end. A cancellation is sent to the PayFast subscriptions API, then recorded.

### Guardian tuition (sandbox only)
- `PAYFAST_TUITION_NOTIFY_URL`, `PAYFAST_TUITION_RETURN_URL` and `PAYFAST_TUITION_CANCEL_URL`, used by `family-tuition-checkout` and `family-tuition-notify`.
- `LEARNORA_GUARDIAN_CONSENT_VERSION`: the approved guardian consent version, used by `family-identity`.

Known risk: `payfast-checkout` and `family-tuition-checkout` were written before the subscription work. They do not send `merchant_key`, and they do not build the signature string in PayFast's documented field order. Test them against the PayFast sandbox before relying on them. `subscription-checkout` follows the documented order and has unit tests.

### PayFast sandbox only
- `PAYFAST_MODE=sandbox` — any other value is rejected by the current checkout and notification functions.
- `PAYFAST_MERCHANT_ID`
- `PAYFAST_PASSPHRASE`
- `PAYFAST_RETURN_URL`: approved staging application return page.
- `PAYFAST_CANCEL_URL`: approved staging application cancel page.
- `PAYFAST_NOTIFY_URL`: `https://gkloowmlfxfrwcxggnzl.supabase.co/functions/v1/payfast-notify`

The merchant key is not embedded in the browser or checkout redirect. The notification function verifies the ITN signature and calls PayFast's sandbox validation endpoint before invoking the database payment-posting function. Pending orders are unique per learner/course and each order permits only one active payment attempt; repeated checkout requests reuse the pending order and active attempt.

Do not switch to production mode. Production payments require explicit approval, provider review, legal review of marketplace funds handling, reconciliation procedures, monitoring and successful sandbox acceptance tests.

## Deployed Edge Functions

| Function | JWT verification | Role |
|---|---|---|
| `learnora-ai` | Required | AI Tutor and Teacher Intelligence |
| `learnora-knowledge-ingest` | Required | Ingest authorised learning material as a private draft |
| `payfast-checkout` | Required | Create a pending course order and sandbox checkout URL |
| `payfast-notify` | Disabled at gateway | Verify PayFast server notifications itself; never trust the caller |
| `learnora-admin` | Required | Permission-scoped platform review and governance workflows |
| `family-identity` | Disabled at gateway (checks the caller JWT itself; username sign-in happens before a session exists) | Parent-created learner usernames, throttled username sign-in |
| `family-tuition-checkout` | Required | Guardian tuition checkout (sandbox) |
| `family-tuition-notify` | Disabled at gateway | Verifies guardian tuition ITNs |
| `livekit-token` | Required | Issues a short-lived LiveKit token after server-side membership and time-window checks |
| `livekit-webhook` | Disabled at gateway | Verifies LiveKit-signed webhooks and records attendance |
| `subscription-checkout` | Required | Starts or cancels a PayFast recurring subscription |
| `subscription-notify` | Disabled at gateway | Verifies subscription ITNs and activates or renews the plan |

The webhook endpoint has JWT verification disabled because PayFast cannot supply a Learnora user JWT. Its own signature and server-validation checks are mandatory.

The `learnora-admin` function requires a valid user JWT and an active permission record in `platform_administrators`. On 16 December 2026 the project owner's account was assigned as the first `platform_owner`, as instructed by the owner. Follow [the platform administrator bootstrap procedure](./platform-admin-bootstrap.md) only after independent account verification.

## Knowledge source publishing

The ingestion endpoint accepts text content (maximum 200,000 characters per request), splits it into chunks and stores a draft source. Draft content is not available to learner AI retrieval. A trusted source-review/publishing workflow is still required. Only ingest material Learnora or the submitting institution is authorised to use.

A private `learnora-verification` storage bucket is configured. Educator evidence uploads are path-scoped and not publicly accessible. The retention schedule, reviewer operating procedure and legal basis for retaining credential evidence still require approval; do not use this bucket for general learner identity documents.

## Financial state definitions

- PayFast ITN validated and payment marked `confirmed`: payment provider confirmation, not bank settlement.
- Reconciled statement line and payment marked `settled`: matched to an imported settlement record.
- Educator earnings: not yet available for withdrawal. Marketplace settlement and payout authority must be validated before enabling payouts.
- Refund request: recorded for review; it is not proof that PayFast has returned funds.
- Refund completed: only set by a trusted server-side workflow after provider confirmation.

## Pre-activation checklist

1. Configure staging URLs and sandbox secrets only.
2. Test invalid signatures, altered amounts, wrong merchant IDs, invalid PayFast validation responses and duplicate ITNs.
3. Confirm duplicate callbacks cannot duplicate enrolments or ledger journals.
4. Test a refund request and manual finance approval/reconciliation workflow.
5. Verify no secrets appear in frontend bundles, logs or client network responses.
6. Confirm a payment failure never grants paid course access.
7. Keep educator payouts disabled until provider and legal arrangements are approved. Recurring subscriptions are implemented for the sandbox; test a full subscribe → renew → cancel cycle before production.

## Platform administrator bootstrap

The first platform owner was assigned on 16 December 2026, at the owner's instruction. No other account is promoted automatically. Follow [the platform administrator bootstrap procedure](./platform-admin-bootstrap.md) only after an approved account exists and its authority is independently verified.
