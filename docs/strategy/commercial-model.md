# Learnora commercial model (recommended, awaiting owner review)

Status: **recommended launch pricing, awaiting review by the owner.** Prices and limits are data in `public.subscription_plans` and `public.plan_features`, set by migrations `20261216110745_credit_bank_access_and_pricing.sql` and `20261216111746_pricing_unit_economics.sql`. Changing a price or a limit needs no code release. All amounts are South African rand (ZAR), stored in cents in `amount_minor`, and are intended as **VAT-inclusive** prices. Finance must confirm Learnora's VAT registration before publishing them.

## Goals the prices balance

1. **No learner is left out because they cannot pay.** The free plan is useful on its own, unused AI help is banked rather than lost, a community pool tops up free learners, and Learnora Access gives Learner Plus at no cost to learners who apply.
2. **Competitive in South Africa.** Learner plans are priced at or below local AI study tools, and family plans cost less per child than buying individual plans.
3. **Every paid plan earns a margin even at its limit.** Limits are sized so that a subscriber who uses everything every day still costs less than the price, after VAT and PayFast fees (see "Unit economics at the limit").
4. **Room to grow.** Annual plans give 2 months free (better cash flow, fewer payment fees). Educators pay less commission as they move up, which rewards growth on the platform. Institutions are invoiced per school.

## Catalogue

| Plan | Price | What it includes |
|---|---|---|
| **Learner Free** | R0 | Free courses, lessons, assessments and live classes; 10 AI tutor messages and 3 practice sets a day; 1 study plan a month. Unused AI help is banked (up to 30 tutor and 9 practice credits, each kept 30 days). Draws up to 5 tutor and 2 practice credits a day from the community pool when the bank is empty |
| **Learnora Access** | R0, by application | Everything in Learner Plus for 12 months, renewable. No income documents; reviewed by a platform administrator |
| **Learner Plus** | R59/month, R590/year | 40 tutor messages and 8 practice sets a day (banked when unused), exam preparation, 8 study plans a month |
| **Learner Pro** | R119/month, R1 190/year | 100 tutor messages and 12 practice sets a day (banked), unlimited study plans, advanced analytics |
| **Parent Free** | R0 | Linked-learner overview, notifications |
| **Family** | R89/month, R890/year | Academic insights, plus **Learner Plus for up to 3 linked children** |
| **Family Plus** | R169/month, R1 690/year | Family plus explained risk alerts, and **Learner Pro for up to 3 linked children** |
| **Educator Starter** | R0 | Host 2 live classes a month, 5 AI teaching requests a day (banked), sell courses at 20% commission |
| **Educator Professional** | R199/month, R1 990/year | 10 live classes a month, 30 AI requests a day, 10% commission |
| **Educator Academy** | R499/month, R4 990/year | 25 live classes a month, 80 AI requests a day, 5% commission |
| **Institution Essential** | R0 | Classes, memberships, course allocation, aggregate reports |
| **Institution Growth** (code `institution_professional_monthly`) | R1 950/month, invoiced | Up to 150 learners (about R13 per learner), cross-class analytics, 60 hosted live classes a month |
| **Institution Enterprise** | Quoted | Integrations, governance, custom terms |

Every plan includes joining the live classes a user belongs to. Only hosting a session counts against a plan, and reconnecting to the same session is free.

Family cover applies to the guardian's earliest-verified active children, up to the plan's number. A revoked link loses cover immediately.

## Credit bank, community pool and Learnora Access

- **Bank.** At the end of each South African day, the unused part of a learner's (or educator's) daily AI allowance becomes credits. Each plan caps the bank at about 3 days of allowance, and each day's credits expire after 30 days. Credits are spent only after today's allowance runs out, soonest-expiring first. If the AI provider fails, the credit is given back.
- **Why Learnora banks its own credits.** Cloudflare's 10 000 free neurons a day are per account and cannot be carried over. Banking is done in Learnora credits, where 1 credit is one request of that feature.
- **Community pool.** Anyone can give banked credits to a pool through "Give to a learner" on the Plans page. Free learners draw from the pool only after their allowance and bank are empty. Pools start at **0** and hold only what people give, or what an operator adds with `topup_credit_pool` (permission `finance:credit_pool`). Nothing is added automatically.
- **Learnora Access.** Learners apply in the app with a reason category, an optional statement and an optional referrer such as a school or NGO. An administrator with `access:review` approves or declines in Platform governance. Approval creates a free 12-month `learner_access` subscription.

## Competitor reference

Public prices checked on 16 December 2026. Re-check them before launch.

| Product (market) | Price |
|---|---|
| Student AI (SA) | R99 / R199 / R299 a month |
| Sgela (SA) | R0 / R50 / R100 a month |
| ExamAce (SA) | about R150–R190 a month |
| SummariesSA (SA) | R149 a month or R699 a year |
| Learnable (SA) | R149 / R249 a month |
| Saving Grace AI (SA) | R275–R650 a month |
| Siyavula Explorer (SA, teacher) | about R169 a month |
| HelloAida (SA, schools) | about R25 per learner a month |
| Teachable (international, creators) | about USD 29 + 7.5% fee, or USD 69 with 0% |

Learner Plus at R59 sits between Sgela and the R99+ tools. Learner Pro at R119 costs less than the middle tiers of most SA tools. Institution Growth works out to about R13 per learner a month at 150 learners, about half the HelloAida reference. Educator Professional at R199 is about a fifth of Teachable's entry plan.

## Unit economics at the limit

Rates are Cloudflare Workers AI's published price for `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, LiveKit Cloud's published overage rate, and an exchange rate of USD/ZAR 17.4.

| Unit | Basis | Cost |
|---|---|---|
| Tutor message | ~1 500 input + 400 output tokens ≈ 122 neurons | ≈ R0.023 |
| Practice set | ~800 input + 1 500 output tokens ≈ 328 neurons | ≈ R0.063 |
| Teacher draft | ~1 500 input + 1 000 output tokens ≈ 245 neurons | ≈ R0.047 |
| Hosted class | 45 min × 30 participants at USD 0.0005/participant-minute | ≈ R11.70 |

Net revenue per subscription is price ÷ 1.15 (VAT), less an assumed PayFast fee of 3.5% + R2.

| Plan | Cost if every allowance is used every day for 30 days | Net revenue | Margin at limit |
|---|---|---|---|
| Learner Free | R12.70 (cost of access, capped) | R0 | −R12.70 |
| Learner Plus | R43.10 | R47.20 | +R4.10 |
| Learner Pro | R92.60 | R97.30 | +R4.70 |
| Family (3 children on Plus) | R129 at the limit, R64 at 50% use | R72.30 | positive up to about 55% average use |
| Family Plus (3 children on Pro) | R278 at the limit, R139 at 50% use | R139 | positive up to about 50% average use |
| Educator Professional | R42 AI + R117 video = R159 | R164 | +R5 |
| Educator Academy | R112 AI + R293 video = R405 | R414 | +R9 |
| Institution Growth | R702 video (60 classes) | R1 626 | +R924 |

Typical use is well below the limits, so real margins should be higher. Family plans are the one place priced on expected use rather than the limit: they assume children use, on average, at most half of their allowance. Watch them first.

The first-launch adjustment (`20261216111746_pricing_unit_economics.sql`) lowered practice caps, set Learner Pro's tutor limit to 100 a day, and covered 3 rather than 4 children in Family Plus. It raised Educator Professional from R149 to R199 and Academy from R399 to R499, and turned unlimited institution hosting into a 60-class fair-use cap. Without these changes, Plus, Pro and both paid educator plans lost money at their limits, mainly through practice sets and video minutes.

## Operating levers

- **Measure.** Platform governance shows Workers AI requests, tokens, estimated neurons and estimated USD per day (`platform_ai_usage_summary`). Compare it with the Cloudflare invoice each month.
- **Adjust without a release.** If average AI cost per paid subscriber goes above 60% of net revenue, lower that plan's daily limit or bank cap in `plan_features`.
- **Fund access.** Budget the cost of Learnora Access learners (up to about R43 a month each at full use) and any pool top-ups from paid-plan margin or sponsorship. Sponsorship has its own provider value, `sponsorship`, so it can be reported separately.
- **Cheaper models.** A smaller Workers AI model for practice-set generation would lower the largest learner cost. Test it for quality before switching.

## Not decided

- VAT treatment, refund and cooling-off terms for subscriptions (Consumer Protection Act).
- Marketplace commission, payouts and third-party funds need legal and PayFast approval. `marketplace_commission_bps` is policy data only; earnings posting does not apply it yet.
- How many children Family plans should cover after real usage data is in.
- The Enterprise pricing method.
- Fixed costs (Supabase, Cloudflare, LiveKit Ship plan at USD 50/month with 150 000 participant-minutes included, staff, POPIA compliance, safeguarding, accounting). Break-even = fixed monthly cost ÷ weighted average margin per paid subscriber. Do not project revenue publicly until there is a quarter of real data.
