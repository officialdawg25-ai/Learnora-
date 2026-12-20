# Rural-first reach, languages and the education frameworks

This document covers sections 13–19 of the blueprint.

**What is not in this document:**
- No statistics about Giyani or Limpopo. Device ownership, data costs, school counts and connectivity must come from the pilot partner or from published sources (Stats SA, ICASA, DBE), cited when they are used.
- No curriculum statements. Each framework below describes *structure and product approach*. Curriculum content enters only from cited official documents (see §11.1).

## 13. Rural-first strategy

### 13.1 Design target

The target user is a learner in a village near Giyani who has:
- an entry-level Android phone with 2–3 GB of RAM and limited free storage (INFERRED target; confirm in the pilot);
- prepaid data bought in small bundles;
- load-shedding or unreliable charging;
- a phone shared with siblings.

The product must still feel premium. That means it is calm, fast and clear. Premium does not mean heavy.

### 13.2 Product rules

1. **Offline is a normal state.** Every core loop works with no network: learn, practise, revise, simulate an exam. The loops are listed in §27.
2. **Data budget.** Every download shows its size before it starts. A data-saver mode is on by default for new installs and blocks video and images above a size cap. A monthly data meter shows what Learnora used.
3. **Battery.** No background polling. Sync runs only when the phone is online and charging, or when the learner taps Sync. The interface is dark-mode friendly with minimal animation.
4. **Storage.** The pack manager shows the space each pack uses. Packs not opened in 30 days are suggested for removal. Text and audio are compressed.
5. **Shared phones.** Several learner profiles live on one device. Switching profiles needs a PIN or picture code. A learner's data is encrypted at rest on the device, and each profile only sees its own data (see §27.4).
6. **Printable.** Revision sheets and practice sets can be exported as PDFs for printing at a school or hub.

### 13.3 Rural Learning Network (community hubs)

```mermaid
flowchart LR
  CLOUD[(Supabase + object storage)] -- "nightly or weekly sync of approved packs" --> HUB["Hub Sync Box<br/>(school, library, community centre)"]
  HUB -- "local Wi-Fi, no mobile data" --> P1[Learner phones]
  HUB -- local Wi-Fi --> P2[Shared tablets]
  P1 -- "evidence queued, uploaded via hub when online" --> HUB
  HUB -- "batched evidence upload" --> CLOUD
```

- **Hub Sync Box (L-23).** A low-cost local server that mirrors the approved packs as static files. Phones download packs over local Wi-Fi and use no mobile data. Learner evidence is uploaded through the hub, signed with each learner's own session token. The hub never holds credentials for other learners.

  **Options compared:**

  | Option | Strengths | Weaknesses |
  |---|---|---|
  | (a) Single-board computer with a captive portal | Cheap | Needs local maintenance |
  | (b) A laptop that already exists at the school | No new hardware | Availability is uncertain |
  | (c) Phone-to-phone sharing with Android Nearby | Needs no hardware | Low reach |

  **Recommendation:** pilot (a) at one or two sites, with (b) as a fallback. Validate (c) later. Hardware prices must be confirmed with suppliers; none are given here.
- **Partners and roles:**

  | Partner | Role |
  |---|---|
  | Schools | Host a hub, give educator time |
  | Libraries and community centres | Host a hub, provide open hours |
  | NGOs | Local facilitation |
  | Universities | Student volunteers as tutors, plus evaluation partners |
  | Local educators | Content review and live classes |
  | Sponsors | Fund the community credit pool and Learnora Access grants. The pool already exists and is admin-funded. |
- **Zero-rating.** Seek a carrier partnership for the Learnora domains. This is BLOCKED: it needs a carrier agreement.

### 13.4 Realistic Giyani pilot

All partners in this section are BLOCKED until named (decision D4).

**Scope:**

| Item | Pilot scope |
|---|---|
| Sites | 1–2 sites: a school and a library or community centre |
| Learners | 1–2 grades, e.g. Grade 10–11 Mathematics, or Grade 4–6 reading and numeracy. The choice depends on the partner. |
| Educators | 2–4 |
| Duration | One school term |

**Before the pilot starts:**
- Ethics and consent: guardian consent for minors, learner assent, and a data-protection impact assessment (§26).
- A baseline: an anonymised diagnostic, plus a device and data survey.

**Measures:**
- weekly active learners at the hub and at home;
- packs downloaded through the hub versus over mobile data;
- sync success rate;
- crash and ANR rate (ANR means "Application Not Responding" on Android);
- mastery transitions;
- retention checks;
- educator time saved;
- learner and guardian feedback.

**Exit criteria (proposed thresholds, to agree with the partner):**
- At least 95% of sync attempts succeed.
- No safeguarding incidents left unresolved.
- Educators report the tool is usable.
- Measured improvement on re-assessment for diagnosed gaps. This counts as correlational evidence only; see §33.

## 14. Multilingual strategy

- **Languages and order.** Start with English, then Xitsonga (the Giyani pilot; confirm the language profile with the partner), Sepedi and isiZulu. Add others later.
- **Three separate layers**, so that each can be reviewed independently:

  | Layer | Translated by | How |
  |---|---|---|
  | (1) Interface strings | Professional translators, then reviewed in context | Message catalogue (`i18next`, or the platform `Intl` API plus JSON catalogues). No i18n layer exists yet (TD5). |
  | (2) Glossaries of key academic terms | Subject educators who are native speakers | Each term has: English term, translation, subject, grade band, reviewer, date, source |
  | (3) AI explanations | Generated, with guardrails | Generated in the home language with the reviewed glossary injected for key terms, and the English academic term always shown alongside |

- **Building academic English.** Explanations can mix the home language with English terms. The mix moves toward more English as the learner's own Language Bridge glossary grows. The learner controls the mix.
- **Quality gate.** No language is labelled "supported" until it has:
  - a reviewed interface catalogue;
  - at least the glossary for the pilot subject;
  - a passed evaluation set of AI explanations, rated by native-speaker educators.

  Until then, it is shown as "Beta".
- **Retrieval.** Add `language_code` filtering (the column already exists on `knowledge_sources`). Use multilingual embeddings, because English full-text search alone fails for home-language queries (TD2).
- **Voice.** Prefer human-recorded audio for core lessons (L-19). Synthetic voices in these languages need evaluation before use (INFERRED quality risk).

## 15. Primary education framework (Grades R–7)

- **Focus areas:**
  - literacy and reading fluency (L-14);
  - numeracy and number sense;
  - language development in the home language and English;
  - foundational science through curiosity tasks;
  - creative tasks;
  - confidence.
- **Experience:**
  - A "Young Learner" environment (§21): large touch targets, audio prompts, picture-based navigation, short sessions (5–10 minutes).
  - Celebration without competition.
  - No open chat with strangers. AI is a constrained "helper" with pre-approved prompts.
- **Adults:** guardian-managed accounts (they exist: learner usernames). Parent Coach Cards (L-21). The educator assigns the work.
- **Evidence:** reading and numeracy competencies; observations by the educator or guardian.
- **Priority:** P1. Delivery is staged after the secondary pilot unless the pilot partner chooses primary first.

## 16. Secondary education framework (Grades 8–12)

- **Focus areas:**
  - subject mastery in Mathematics, Mathematical Literacy, Physical Sciences, Life Sciences and Languages;
  - study methods (L-17, L-18, L-25);
  - PASS exam preparation (§11);
  - career discovery (§19, §20).
- **Experience:** the "Secondary Learner" environment, with a focused, editorial feel: Today → Continue → Practise → Exam prep.
- **Evidence:**
  - the full Learning Intelligence Profile;
  - readiness from Grade 11;
  - educator class insights.
- **Priority:** P0/P1. **This is the recommended pilot band**, because Learnora's existing tools (assessment, tutor, live classes) and its commercial plans fit it best.

## 17. Tertiary education framework (university and TVET)

- **Focus areas:**
  - module support for university and TVET;
  - advanced mathematics, engineering and science simulations (L-13);
  - programming (L-12);
  - research and academic writing (L-09, L-15);
  - referencing;
  - assessment preparation.
- **Structure:**
  - Institutions or educators define their own competency frameworks using `organisation_id` on `competency_frameworks` (this exists).
  - Learnora does not invent module outcomes.
  - TVET programme structures must be cited from official DHET or QCTO documents, or provided by the institution.
- **Integrity:** the transparent AI-use log, citation verification and plagiarism awareness (§25.3).
- **Priority:** P2.

## 18. Lifelong learning framework

- **Focus areas:**
  - professional development;
  - entrepreneurship;
  - financial literacy;
  - digital and AI literacy;
  - industry skills.
- **Model:**
  - Educator academies sell courses. Commerce and the ledger already exist.
  - Credentials are issued as `platform_completion`.
  - `accredited_qualification` is used **only** with the accrediting body's verified record (the schema distinguishes these; see §4.2).
- **Experience:** "Adult and Professional", with self-paced, goal-based plans and no school framing.
- **Priority:** P2/P3.

## 19. Academic Bridge

The Academic Bridge connects a learner's current, evidenced capability to a *verified* pathway.

**User journey:**
1. The learner sets an aspiration, e.g. "civil engineer".
2. Learnora shows the related school subjects as **"commonly related subjects"**, never as admission requirements.
3. It shows **verified pathway records** for specific institutions and programmes. Each record has:
   - the official source URL;
   - the date it was verified;
   - the requirements, quoted with a "check the official page; requirements change" notice.
4. It compares those requirements with the learner's subject choices and mastery, e.g. "Mathematics readiness: Developing (provisional)".
5. It suggests preparatory learning in Learnora.
6. It links bursaries and opportunities that have verified records (§20).
7. It produces an application preparation checklist (documents, timelines) from the verified records only.

**Data:**
- **Proposed:** `pathway_programmes`, holding institution, programme, qualification type, requirements (structured fields and a source quote), source_url, verified_at, verified_by, and review_due.
- **Alternatively**, extend `learning_opportunities` with an `opportunity_type` of `programme`. **Recommended:** extend it. That reuses the existing verification fields and avoids a duplicate table.

**Rules:**
- Never compute a "chance of admission".
- Never show a requirement without a source.
- Expired records are hidden automatically.
- Mentorship is offered only through vetted mentors, with child-safety rules (§26).

**Priority:** P2. **Status:** PROPOSED, built on the PARTIAL opportunity schema.
