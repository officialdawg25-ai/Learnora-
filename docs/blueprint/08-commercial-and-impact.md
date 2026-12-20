# Commercial model, impact measurement, cost and sustainability

This document covers sections 28, 33 and 35. It builds on [commercial-model.md](../strategy/commercial-model.md), which holds the live catalogue, the competitor prices and the unit economics. The owner has not yet reviewed it ("I will review it after").

**What this document does not contain:**
- No market sizes.
- No customer-acquisition costs.
- No revenue forecasts.

Every number below is either a list price already in the database or a unit cost calculated from a provider's published rate. Anything that is an assumption is labelled as one.

## 28. Commercial model

### 28.1 The five directive tiers, mapped to what already exists

There is no new payment system and no duplicate plans. The directive's tiers are **brand names on top of the existing `subscription_plans` rows**. Renaming is a display and label change only. Plan codes stay the same, so existing subscriptions are unaffected.

| Directive tier | Existing plan(s) (VERIFIED in DB) | Price today | Proposed 2.0 positioning |
|---|---|---|---|
| **Learnora Essential** | Learner Free | R0 | Core learning, diagnostics, Foundation Recovery, offline packs, Memory Forge, and daily AI help that is banked when unused. **Essential learning is never paywalled.** |
| **Learnora Plus** | Learner Plus; Family (covers 3 children with Plus) | R59/mo; R89/mo | Expanded tutoring, the full PASS suite (simulator, readiness, AI Examiner for typed answers), and Laboratory tools |
| **Learnora Pro** | Learner Pro; Family Plus | R119/mo; R169/mo | Higher AI limits, handwritten AI Examiner, Research Companion, Writing Studio, and tertiary tools |
| **Learnora Institutions** | Institution Essential (R0), Growth (R1,950/mo for up to 150 learners), Enterprise (quoted) | as listed | Coverage and risk dashboards, intervention planning, roster import, hub support |
| **Learnora Opportunity Fund** | Learnora Access grants plus community credit pools (VERIFIED functions) | R0 to the learner | Adds sponsor-funded pools, sponsored seats and hub funding (see 28.3) |

Educator plans (Starter, Professional, Academy) continue unchanged as the supply side of the platform.

### 28.2 Pricing hypotheses to validate

These are hypotheses, not facts. Each one has a way to test it.

| # | Hypothesis | How to validate |
|---|---|---|
| H1 | R59/mo is affordable for many urban families, and R89/mo for a family of three | Pilot price tests: show each price to randomly assigned groups and measure conversion. Run a willingness-to-pay survey (Van Westendorp method) with consenting parents. |
| H2 | Rural learners mostly cannot pay. The Opportunity Fund plus Essential must carry them. | Pilot baseline survey of devices, data and spending. Track uptake of Access applications. |
| H3 | Schools will pay about R13 per learner per month for evidence-based intervention tools | Two to three school conversations, then a pilot with a written evaluation |
| H4 | Sponsors (corporate social investment budgets, foundations) will fund pools for named communities | Draft a sponsor pack. Measure conversion from conversations, and record it as real data, not projections. |
| H5 | Educators will pay for academy tools at the commission levels set | Track educator plan upgrades during the pilot |

### 28.3 Opportunity Fund design (PROPOSED, extending existing functions)

1. **Sponsored pools.** Each sponsor gets a pool ring-fenced to a community, school or hub. This uses the existing `credit_pools` with a scope field. Admins top it up with `topup_credit_pool`, which already exists.
2. **Sponsored seats.** A sponsor pays for N Learnora Access seats, assigned through the existing Access review. One ledger journal is recorded per sponsorship.
3. **Hub funding.** Covers the hardware and data costs of a hub (L-23).
4. **Transparency.** Sponsors receive aggregated, anonymised reports only: seats used, packs downloaded and mastery transitions. They never see individual learner data.
5. **What Learnora will not do:**
   - No ads to children.
   - No sale of learner data.
   - No sponsor branding inside lesson content.

### 28.4 Revenue streams and segments (qualitative)

- **Revenue streams:**
  - consumer subscriptions (Plus, Pro, Family);
  - educator subscriptions and course commission;
  - institutional licences;
  - sponsorships;
  - in future, licensed content partnerships.
- **Entering the South African market:**
  1. Start with the pilot partner (D4).
  2. Then educators and small academies (supply).
  3. Then urban families (paid demand).
  4. Then schools (institutional).
- **International expansion (P3).** The schema already supports country-scoped frameworks (`competency_frameworks.country_code`). Expand only after South African outcome evidence exists. Possible first targets are curricula in other Southern African Development Community (SADC) countries, subject to a content licence.

## 33. Educational impact measurement

**Principles:**
- Measure learning, not screen time.
- Separate **correlation** from **causal evidence**.
- Design every evaluation so that an independent evaluator could repeat it.

| Indicator | Measure | Source | Evidence level |
|---|---|---|---|
| Foundational improvement | Share of diagnosed prerequisite gaps that reach `demonstrated` within 4 weeks | Evidence and mastery tables | Descriptive |
| Topic mastery | Mastery transitions per learner per month | Mastery history | Descriptive |
| Retention | Correct rate on delayed checks (7 days or more, and 30 days or more) | Memory Forge | Descriptive |
| Reading comprehension | Change on levelled passages (literal, inferential, evaluative) | Reading items | Pre and post |
| Maths competence | Pre and post diagnostic on the same competencies, with parallel item forms | Diagnostics | Pre and post |
| Independent problem solving | Share of correct answers on transfer items without hints | Evidence flags | Descriptive |
| Exam preparation | Readiness band distribution, simulator accuracy over time | PASS | Descriptive |
| Exam performance | Official results, **only** when the learner or guardian shares them with consent. Never inferred. | Self-reported, with consent | Correlational |
| Consistency | Weeks with at least 3 study sessions | Activity | Descriptive |
| Rural participation | Active learners by hub or home, and data used | Sync and pack logs | Descriptive |
| Accessibility | Share of key flows passing the WCAG audit, plus assistive-technology user feedback | QA | Audit |
| AI accuracy | Evaluation-set accuracy per subject and language; examiner-versus-educator agreement (Cohen's kappa) | Evaluation and review | Measured |
| Cost per learner | AI, video, storage and hub cost ÷ active learners | `platform_ai_usage_summary` plus invoices | Measured |
| Cost per learning improvement | Cost ÷ number of gaps closed (demonstrated) | Combined | Measured |

**How the evidence becomes causal:**

| Stage | Design | What it shows |
|---|---|---|
| 1 | Pre and post comparison | Correlation only |
| 2 | Comparison with a matched non-user group at the same school, with consent | Stronger, but still not causal |
| 3 | Randomised or staggered rollout across classes, run with a university evaluation partner and ethics approval | Causal evidence |

Learnora will not publish an impact claim beyond the level its evidence supports.

**Anti-metrics.** Time-in-app and streak length are **not** success measures.

## 35. Cost and sustainability

### 35.1 Unit costs

Calculated from published provider rates. Details are in [commercial-model.md](../strategy/commercial-model.md).

| Unit | Cost |
|---|---|
| AI tutor exchange | about R0.023 |
| Practice set | about R0.063 |
| Teacher draft | about R0.047 |
| Hosted live class (45 min × 30 people) | about R11.70 |
| Workers AI free allowance | 10k neurons per day, per account |

### 35.2 Cost of the free tier per learner

- **Upper bound.** A free learner who uses the full allowance every day costs at most **R12.70 a month**. This figure is from the commercial model, at the limit.
- **Typical use.** Not yet measured.
- **Deterministic features cost nothing extra.** Diagnostics, Memory Forge, the Prerequisite Detective and offline packs carry **no per-use AI cost**. The free experience can be educationally meaningful even if AI use is throttled.

### 35.3 Fixed and semi-fixed costs (to be confirmed by the owner; not estimated here)

- Supabase plan tier and point-in-time-recovery add-on.
- Static hosting (after decision D3).
- LiveKit plan (Ship at $50/mo includes 150k participant-minutes, per the earlier research).
- Email provider.
- Domain.
- Hub hardware.
- Content review time (the largest real cost, because native-speaker and subject reviewers are people).
- Legal review (§26).

### 35.4 Sustainability levers

1. Use deterministic code before AI, and route work to cheap models first (§10).
2. Cache explanations for pack items, so many learners reuse one generation.
3. Bank credits instead of raising caps.
4. Make sure institutional and sponsor revenue covers Essential.
5. Fund annual plans (two months free) to steady cash flow.
6. Review margin at the limit monthly, using the admin AI-usage panel.

**Owner decisions needed:** VAT registration status, the PayFast fee assumption (3.5% + R2), and the content-review budget.
