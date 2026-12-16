# Supabase project notes

Project reference: `gkloowmlfxfrwcxggnzl` (Learnora).

The remote migration ledger (`supabase_migrations.schema_migrations`) was re-synchronised with this directory on 16 December 2026. There is now exactly one SQL file per applied remote migration (76 at the sync; 83 after the 16 December 2026 feature migrations listed at the end), and each file name uses the exact remote version and name, so `supabase migration list` shows local and remote in agreement.

How the sync was verified:

- Every file was compared with the SQL stored in the remote ledger. Files whose content differed from the ledger only in comments, line wrapping or whitespace were kept as they were, so their explanatory comments are preserved.
- Two files had real differences and were replaced with the exact SQL that was applied remotely:
  - `20261122121329_learnora_atomic_educator_and_course_reviews.sql`: the live `review_course_publication` declares its module and lesson counters as `integer`; the repository previously had `bigint`.
  - `20261122165402_guardian_parent_portal_snapshot.sql`: the function comment wording differs. The function logic is unchanged.
- Eighteen files were renamed from hand-picked placeholder versions (for example `20261122150000`, `…160000`, `…310000`) to the timestamps the remote actually recorded. Their content was not changed.
- `20261122150006_personalised_discovery_signals.sql` was applied remotely but was missing from this branch; it was restored from `main`.
- `learner_discovery_role_gate` was applied twice remotely (versions `20261122151145` and `20261122151254`, identical SQL). Both versions are kept so the local and remote histories line up. The SQL is idempotent.
- Every live public/private table, view, function, trigger, RLS policy (public and storage) and storage bucket is created by at least one file here. The only live extensions not created by a migration are `pg_stat_statements` and `uuid-ossp`, which Supabase installs by default.

Rules for future changes: create new migrations with `supabase migration new <name>` (or the Supabase MCP `apply_migration`), and commit the file under the exact version that was applied. Never edit a migration that has already been applied; add a new one instead.

## Applied migration history

- 20261122103407 — learnora_core_learning_foundation
- 20261122103505 — learnora_rls_hardening_and_auth_profiles
- 20261122104247 — learnora_public_discovery_and_privilege_restrictions
- 20261122104407 — learnora_index_and_academy_tenancy_fix
- 20261122104911 — learnora_assessment_key_and_progress_integrity
- 20261122104924 — learnora_course_visibility_and_assessment_key_grants
- 20261122105740 — learnora_least_privilege_grants
- 20261122110656 — learnora_educator_operations
- 20261122110918 — learnora_commercial_ledger
- 20261122110947 — learnora_ai_knowledge
- 20261122111114 — learnora_payfast_verification
- 20261122111343 — learnora_institutions_safeguarding
- 20261122111422 — learnora_academic_intelligence
- 20261122111459 — learnora_refunds_reconciliation
- 20261122111558 — learnora_public_api_hardening
- 20261122111620 — learnora_knowledge_ingestion
- 20261122111813 — learnora_credential_public_verification
- 20261122111925 — learnora_academy_team_analytics_rls
- 20261122112132 — learnora_performance_policy_consolidation
- 20261122112552 — learnora_ai_message_integrity
- 20261122112646 — learnora_age_appropriate_signup
- 20261122112826 — learnora_private_verification_storage
- 20261122112914 — learnora_platform_governance
- 20261122113628 — learnora_platform_admin_fk_index
- 20261122114018 — learnora_invitation_acceptance
- 20261122114147 — learnora_invitation_discovery
- 20261122114827 — learnora_learning_progress_assessment_engine
- 20261122114955 — 20261122120000_learnora_anonymous_grant_hardening
- 20261122115156 — learnora_assessment_submission_key_validation
- 20261122115411 — learnora_assessment_null_payload_guard
- 20261122115759 — learnora_private_learning_workflows
- 20261122120542 — learnora_institution_verification_review
- 20261122120613 — learnora_checkout_concurrency_guards
- 20261122120831 — learnora_institution_verification_fk_indexes
- 20261122120936 — learnora_institution_verification_atomic_review
- 20261122121329 — learnora_atomic_educator_and_course_reviews
- 20261122122448 — learnora_anonymous_academy_policy_fix
- 20261122131623 — learnora_guardian_connection_consent
- 20261122131854 — learnora_guardian_atomic_review
- 20261122132040 — learnora_guardian_fk_indexes
- 20261122132217 — learnora_guardian_notifications
- 20261122145700 — role_aware_learning_experience
- 20261122145844 — discovery_directory_controls
- 20261122150006 — personalised_discovery_signals
- 20261122150152 — learning_space_discussions
- 20261122150458 — learning_space_authorization
- 20261122150627 — respect_registered_account_types
- 20261122150645 — preserve_primary_account_roles
- 20261122150736 — harden_public_rpc_permissions
- 20261122150840 — enforce_guardian_account_roles
- 20261122150854 — backfill_pending_guardian_roles
- 20261122151117 — notification_read_state
- 20261122151145 — learner_discovery_role_gate
- 20261122151254 — learner_discovery_role_gate
- 20261122151446 — role_gate_academic_operations
- 20261122151527 — directory_policy_and_fk_indexes
- 20261122151546 — guardian_relationship_rls_role_gate
- 20261122151716 — institution_role_application_details
- 20261122165402 — guardian_parent_portal_snapshot
- 20261122171627 — parent_family_360
- 20261122171651 — parent_family_workspace_rpcs
- 20261122171657 — parent_profile_media
- 20261122171846 — parent_institution_integration_and_rpc_hardening
- 20261122172728 — family_event_notifications
- 20261122172737 — family_conversation_reauthorization
- 20261122173030 — family_sensitive_tables_backend_only
- 20261122173221 — family_institution_record_publishing
- 20261122173234 — family_institution_learner_claim
- 20261122173250 — require_verified_institution_for_family_records
- 20261123125318 — educator_trust_phase1_foundation
- 20261123125850 — educator_trust_remove_duplicate_role_gate
- 20261123130223 — educator_role_gate_rls_safe_lookup
- 20261123130802 — educator_class_roster_rpc
- 20261123131043 — educator_learner_progress_rpc
- 20261123131304 — educator_course_roster_rpc
- 20261123131555 — educator_course_publication_workflow
- 20261216061722 — learner_username_login_throttle
- 20261216062848 — feature_entitlements
- 20261216062923 — live_classroom
- 20261216064733 — subscription_billing
- 20261216064821 — learning_intelligence
- 20261216110745 — credit_bank_access_and_pricing (credit bank, community pool, Learnora Access, family cover, launch catalogue)
- 20261216111746 — pricing_unit_economics (limits and prices sized so paid plans keep a margin at their limit)

## Security and operating notes

- RLS is enabled on every public table: 97 after the feature migrations, checked in CI and with `pg_class` on 16 December 2026. Anonymous table privileges are restricted to SELECT on `academies`, `courses` and `credential_verification_index` only.
- Anonymous access is limited to explicitly public discovery and the minimal public credential verification index.
- Financial journals, webhook events, settlement imports, safeguarding cases and credential verification index writes are server-controlled.
- Payment callbacks are not treated as proof of bank settlement. PayFast payment confirmation and statement reconciliation are separate states.
- Pending orders are unique per learner/course, and each order can have only one active payment attempt. Checkout reuses an existing pending order/payment attempt under concurrent requests.
- The PayFast Edge Functions are sandbox-only; production checkout is deliberately disabled. The `learnora-admin` function is JWT-protected and requires an explicit active permission record. The project owner's account became the first `platform_owner` on 16 December 2026.
- Twelve Edge Functions are deployed (checked 16 December 2026): `learnora-ai`, `learnora-knowledge-ingest`, `payfast-checkout`, `payfast-notify`, `learnora-admin`, `family-identity`, `family-tuition-checkout`, `family-tuition-notify`, `livekit-token`, `livekit-webhook`, `subscription-checkout` and `subscription-notify`. Sources are versioned under `supabase/functions`. Functions that receive provider webhooks run with gateway JWT verification off and check their own signatures. Until their secrets are configured (see `docs/operations/provider-configuration.md`), they return 503.
- AI is provider-independent at the application gateway, but a provider/model/key must be configured before responses can be generated.
- One private `learnora-verification` storage bucket is configured for educator evidence; no test users or demo records have been created. Date of birth is collected at signup for age-aware feature routing; unknown age is treated conservatively by AI services.
- Health and security advisors returned no findings after moving privileged learning-write functions into the non-exposed `private` schema and retaining `SECURITY INVOKER` public RPC wrappers. Adversarial tests remain required before production. Performance advisor findings are informational unused-index notices on a largely empty database; indexes were not removed without workload evidence.

Before using Supabase CLI against another environment, compare `supabase migration list --remote` with these files. Do not blindly reapply migrations already present remotely.

## Tests

- `supabase/tests/security_invariants.sql`: RLS on every public table, no anonymous writes, and no definer functions callable by anonymous users.
- `supabase/tests/behaviour/*.sql`: behaviour tests for entitlements, live-classroom access windows, idempotent subscription billing, mastery and risk-signal rules, and (050) the credit bank, community pool, Learnora Access review and family cover.
- CI replays every migration on PostgreSQL 17 with Supabase platform stubs, then runs both sets of tests (`.github/workflows/ci.yml`, `database` job).
