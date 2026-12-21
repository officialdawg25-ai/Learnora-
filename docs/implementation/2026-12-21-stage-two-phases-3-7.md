# Stage Two, Phases 3 to 7: verification note (21 December 2026)

Status words: VERIFIED (tested and, where it applies, live in production), PARTIAL, BLOCKED, BROKEN.

## How each claim was checked

- **Database:** every migration replays from empty on Postgres 17 together with the behaviour tests `010` to `100` ("Database checks passed").
- **Production:** each migration was applied and then compared with the local replay. The md5 of every function body matches:
  - Phase 3: 33 functions;
  - Phase 4: 17 functions;
  - Phases 6 and 7: 11 functions.

  Grants were also checked: anon can execute none of the new functions, and the roster import log has no client grant. The repo files carry their production ledger versions.
- **Screens:** `tests/e2e/mocked-flows.cjs` passes 61 checks with no page errors. The checks run against a mocked Supabase, so no real data is touched. The screenshots were reviewed by eye.
- **Logic on the device:**
  - `npm test` passes 36 unit tests: CSV, device profiles, revision sheet, maths steps and the checker.
  - 45 Deno tests cover the answer checker.

## Phase 3: PASS. VERIFIED (production), with two parts blocked

Papers, item bank, simulator, readiness, disputes and the sprint planner are all live in production. The examiner marks expression answers with the deterministic checker. Two parts remain blocked:
- AI rubric marking needs Cloudflare AI credentials and an agreement study against educators;
- the past-paper library needs the licensing decision (D1).

No reviewed items are loaded yet.

## Phase 4: Learning Laboratory. VERIFIED (production)

- **Confidence Check and calibration:** answers given offline carry no confidence rating.
- **Knowledge map and learning rhythm:** the rhythm has no streak to lose.
- **Daily question and the maths workspace:** both run on the device.
- **Intervention groups:** groups carry no labels about learners.
- **Notifications:** preferences and in-app notices for exam marking and disputes work. Email and push are BLOCKED on a delivery provider, and the screen says so.
- **Moderation:** the report button, auto-hide after three reporters, the moderation queue and the audit log all work.
- **Production defect fixed:** the select policies on `learning_spaces` and `learning_space_memberships` referred to each other. Every signed-in read of community spaces, memberships or posts failed with "infinite recursion detected in policy". After the fix, signed-in reads in production return rows normally.

## Phase 5: Rural-first. PARTIAL

- **Shared-device profiles (R-03): VERIFIED.**
  - Only the names that people choose to keep are stored. Passwords and sign-in tokens are never stored.
  - "Switch person" signs the current person out first.
  - This work also fixed an existing bug: the password typed at sign-in stayed in memory after sign-out, so on a shared phone the next person's form could submit it.
- **Printable revision sheet (R-05): PARTIAL.**
  - The sheet lists topics still being built and the questions due for review. It prints no answers.
  - Print and save-as-PDF work in browsers, checked with print emulation and a PDF render.
  - The Android app's WebView has no print screen, so the app tells the learner to use the browser instead.
- **BLOCKED:**
  - the hub sync box needs hardware;
  - audio lessons need reviewed recordings;
  - the Xitsonga, Sepedi and isiZulu catalogues need native-speaker reviewers;
  - zero-rating needs network partners.

## Phase 6: Academic pathways. VERIFIED workflow, no content

- **Opportunity curation (O-01):**
  - One person adds a record with its official https source. A different person checks it and records what they checked.
  - Learners see a record only while all of these hold: it is published, it was checked within 180 days, the deadline has not passed, and the source link is not marked broken.
  - Any edit sends the record back for a new check.
  - The old one-step publish in `learnora-admin` can no longer publish, because the database constraint refuses a record that no second person has checked. Its screen was replaced.
- **My Future Self (O-02):** private to the learner. It shows only checked records, each with a link to the official page. It states no admission requirements.
- **No opportunity records exist in production.** None were invented.

## Phase 7: Institutional expansion. PARTIAL

- **Roster CSV import and export (N-02):**
  - The import invites existing accounts only, sends no email, and accepts up to 200 rows per import and 500 rows a day. Every import is audited.
  - The export contains names, roles and status only, never emails. Cells that start with `=`, `+`, `-` or `@` are escaped so spreadsheets don't run them as formulas.
  - **Privacy note:** the import tells a manager whether an email has an account. This is limited to managers of verified organisations and is rate-limited and audited.
- **Coverage (N-01):** groups under 5 learners are hidden, and so is any split that would reveal a group under 5. The risk dashboard is not built.
- **BLOCKED:**
  - OneRoster and LTI need a partner;
  - academy ledger and settlement go-live (F-07) needs PayFast credentials and an owner decision.

## Owner actions

- Give curators and checkers the `opportunity:curate` and `opportunity:verify` permissions, and moderators `community:moderate`. The `platform_owner` role already has all three.
- Choose an email or push provider for notifications.
- Turn on leaked-password protection in Supabase Auth.
- Unchanged from earlier phases: Cloudflare AI, LiveKit and PayFast credentials; legal review of consent text; the release keystore; decisions D1, D3 and D4; native-speaker reviewers; hub hardware.
