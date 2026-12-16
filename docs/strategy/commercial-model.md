# Learnora commercial model (proposed)

Status: **proposed**. These prices are launch proposals and have not yet been approved. They are stored as data in `public.subscription_plans` and `public.plan_features`, created by migration `20261216062848_feature_entitlements.sql`. Changing a price or a limit needs no code release: an operator with the service role updates the rows. Every amount is in South African rand (ZAR), stored in cents in `amount_minor`. Prices include VAT only if Learnora is VAT-registered at launch; finance must confirm this before the prices are published.

## Principles

- Free plans stay useful. A learner on the free plan can enrol in free courses, finish lessons, sit assessments, join the live classes they are invited to and get limited AI help. Paid plans add capacity and depth. They never unlock safety or core learning.
- Entitlements are enforced on the server: `private.resolve_entitlement`, `public.consume_entitlement` (service role only) and a database trigger that guards paid-course publication. The browser only displays the result of `my_entitlements()`.
- Usage windows reset at midnight Africa/Johannesburg time (day) or on the 1st of the month (month).
- A user holds their role's free plan plus any active paid subscription for that audience. The highest limit applies.
- Paid self-serve plans are billed through PayFast recurring subscriptions (sandbox only at the moment). Institution Professional and Enterprise are sold by invoice and quote, so `self_serve=false`.

## Catalogue

| Plan | Audience | Price (ZAR) | Key limits |
|---|---|---|---|
| Learner Free | learner | 0 | AI tutor 15/day, practice sets 3/day, study plan 1/month |
| Learner Plus | learner | 79 / month, or 790 / year | AI tutor 60/day, practice 20/day, study plans 8/month, exam preparation |
| Learner Pro | learner | 149 / month, or 1 490 / year | AI tutor 250/day, practice 100/day, unlimited study plans, advanced analytics |
| Parent Free | parent/guardian | 0 | Linked-learner overview, notifications |
| Family | parent/guardian | 99 / month | Academic insights |
| Family Plus | parent/guardian | 179 / month | Insights plus explained academic risk alerts |
| Educator Starter | educator | 0 | AI teaching assistant 10/day, host 8 live classes/month |
| Educator Professional | educator | 199 / month | Assistant 100/day, 60 live classes/month, publish paid courses |
| Educator Academy | educator | 449 / month | Assistant 400/day, unlimited live classes, paid courses |
| Institution Essential | institution | 0 | Core management |
| Institution Professional | institution | 6 500 / month (invoiced) | Institution analytics, unlimited live classes |
| Institution Enterprise | institution | Quoted | Integrations, governance, custom terms |

Every plan includes joining live classes the user is a member of. For a host, only the first token per session counts as usage, so reconnecting is free.

## Marketplace

Paid courses are sold per course through the existing PayFast checkout (`payfast-checkout`). Publishing a paid course requires Educator Professional or Academy. The marketplace commission, payout schedule and handling of third-party funds still need legal and PayFast approval. Educator payouts stay disabled until they have it.

## Unit-cost assumptions to validate

- AI: Cloudflare Workers AI, using `@cf/meta/llama-3.3-70b-instruct-fp8-fast` by default. The cost per message must be measured once the account is live, before the free limits are confirmed.
- Video: LiveKit Cloud, billed per participant-minute. Starter's 8 hosted sessions per month assume about 45 minutes and 30 participants each. Measure this before launch.
- Payments: PayFast transaction fees apply to each recurring charge. Annual plans reduce the number of fees charged.

## Not decided

- VAT treatment, refund and cooling-off terms for subscriptions (Consumer Protection Act), and discounts for schools or learners in need.
- Whether Family plans should include more than one guardian per household.
- The Enterprise pricing method.
