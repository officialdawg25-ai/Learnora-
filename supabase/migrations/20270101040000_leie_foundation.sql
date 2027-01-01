-- Learnora Education Intelligence Engine (LEIE), part 1: tables, lifecycle and pipeline functions.
--
-- Additive only. It extends knowledge_sources, knowledge_chunks and exam_papers
-- with nullable columns and adds new tables. Nothing existing is renamed,
-- rewritten or removed. Topics are public.competencies and hosted exam questions
-- are public.exam_paper_items: LEIE links to them and makes no second copy.
--
-- Trust rules enforced here, not in the app:
--   * Extracted text lives in document_passages, which no learner or AI path can read.
--     It is copied to knowledge_chunks only when a named person approves the version.
--   * A document moves only along the allowed lifecycle steps (private.leie_step_allowed).
--   * Text reaches the AI or learners only if that institution's recorded terms permit it.
--     Until somebody records that, an approved document is published as a link.
--   * ingestion_events and content_verifications cannot be edited or deleted.
--
-- Rollback (manual; run only with owner approval): drop the leie_* functions in
-- public and private, drop the tables created below, and drop the columns added to
-- knowledge_sources, knowledge_chunks and exam_papers.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- 1. Registry
-- ---------------------------------------------------------------------------
create table public.education_sources (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9-]{1,40}$'),
  name text not null,
  authority text not null,
  jurisdiction text not null default 'South Africa',
  role_note text not null,
  homepage_url text not null check (homepage_url ~ '^https?://'),
  enabled boolean not null default true,
  -- What the institution's own terms allow. 'unknown' is treated as "not permitted" for reuse of text.
  automated_access text not null default 'unknown' check (automated_access in ('unknown','permitted','refused')),
  download text not null default 'unknown' check (download in ('unknown','permitted','refused')),
  internal_processing text not null default 'unknown' check (internal_processing in ('unknown','permitted','refused')),
  ai_grounding text not null default 'unknown' check (ai_grounding in ('unknown','permitted','refused')),
  learner_text text not null default 'unknown' check (learner_text in ('unknown','permitted','refused')),
  needs_licence boolean not null default false,
  terms_url text check (terms_url is null or terms_url ~ '^https?://'),
  terms_note text check (terms_note is null or length(terms_note) <= 2000),
  terms_reviewed_by uuid references public.profiles(id) on delete set null,
  terms_reviewed_at timestamptz,
  attribution text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.source_connectors (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.education_sources(id) on delete restrict,
  code text not null unique check (code ~ '^[a-z][a-z0-9-]{1,60}$'),
  name text not null,
  kind text not null check (kind in ('html_index','feed','sitemap','json_api','manual')),
  entry_urls text[] not null default '{}',
  allowed_hosts text[] not null default '{}',
  config jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  enabled boolean not null default false,
  interval_minutes integer not null default 1440 check (interval_minutes between 60 and 43200),
  recheck_days integer not null default 7 check (recheck_days between 1 and 365),
  min_delay_ms integer not null default 3000 check (min_delay_ms between 1000 and 120000),
  max_open_jobs integer not null default 20 check (max_open_jobs between 1 and 200),
  max_bytes bigint not null default 26214400 check (max_bytes between 10240 and 104857600),
  next_check_at timestamptz not null default now(),
  health text not null default 'never_checked' check (health in ('never_checked','connected','degraded','blocked','unreachable')),
  last_checked_at timestamptz,
  last_success_at timestamptz,
  last_error_class text,
  last_error text,
  consecutive_failures integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index source_connectors_source_idx on public.source_connectors(source_id);
create index source_connectors_due_idx on public.source_connectors(next_check_at) where enabled;

-- What each watched page looked like last time, so an unchanged page is not read again.
create table public.source_pages (
  connector_id uuid not null references public.source_connectors(id) on delete cascade,
  url text not null,
  etag text,
  last_modified text,
  links_sha256 text,
  links jsonb not null default '[]'::jsonb,
  last_status integer,
  checked_at timestamptz not null default now(),
  primary key (connector_id, url)
);

create table public.curriculum_subjects (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{1,60}$'),
  name text not null unique,
  aliases text[] not null default '{}',
  grade_min smallint not null default 0 check (grade_min between 0 and 12),
  grade_max smallint not null default 12 check (grade_max between 0 and 12),
  check (grade_min <= grade_max)
);

-- ---------------------------------------------------------------------------
-- 2. Documents and versions
-- ---------------------------------------------------------------------------
create table public.source_documents (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.education_sources(id) on delete restrict,
  connector_id uuid not null references public.source_connectors(id) on delete restrict,
  url text not null unique check (length(url) <= 2000),
  title text not null check (length(title) between 1 and 400),
  found_on_url text,
  link_context text check (link_context is null or length(link_context) <= 1000),
  etag text,
  last_modified text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  missing_since timestamptz,
  next_check_at timestamptz,
  latest_version_id uuid,
  published_version_id uuid
);
create index source_documents_connector_idx on public.source_documents(connector_id, first_seen_at);
create index source_documents_source_idx on public.source_documents(source_id);
create index source_documents_recheck_idx on public.source_documents(next_check_at) where next_check_at is not null;

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.source_documents(id) on delete restrict,
  version_no integer not null check (version_no > 0),
  state text not null default 'discovered' check (state in ('discovered','retrieval_pending','downloaded','quarantined','scanned','extracted',
    'classified','curriculum_mapped','validation_pending','verified','indexed','published',
    'rejected','duplicate','retry_pending','processing_failed','superseded','archived')),
  resume_state text,
  -- the file exactly as retrieved
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  byte_size bigint,
  declared_type text,
  detected_type text check (detected_type is null or detected_type in ('pdf','docx','xlsx','csv','html','text')),
  original_filename text,
  original_key text,
  retrieved_at timestamptz,
  retrieved_from text,
  etag text,
  last_modified text,
  -- safety checks
  safety_scan jsonb,
  antivirus jsonb,
  -- extraction
  extracted_key text,
  extraction_method text check (extraction_method is null or extraction_method in ('text_layer','ocr','mixed','markup')),
  page_count integer,
  text_chars integer,
  text_sha256 text,
  extraction_quality numeric(4,3) check (extraction_quality is null or extraction_quality between 0 and 1),
  quality_flags text[] not null default '{}',
  page_summary jsonb not null default '[]'::jsonb,
  -- classification (machine estimate until classified_by is set)
  document_type text check (document_type is null or document_type in ('curriculum_statement','curriculum_policy','curriculum_amendment','teaching_plan',
    'exam_guideline','question_paper','memorandum','exam_timetable','diagnostic_report','circular','qualification_standard','quality_assurance',
    'statistics_report','report','learner_resource','other')),
  subject_code text references public.curriculum_subjects(code),
  grade_min smallint check (grade_min between 0 and 12),
  grade_max smallint check (grade_max between 0 and 12),
  academic_year smallint check (academic_year between 1990 and 2100),
  exam_session text check (exam_session is null or exam_session in ('november','may_june','feb_march','june','september','supplementary','exemplar')),
  paper_number smallint check (paper_number between 1 and 4),
  language_code text check (language_code is null or language_code ~ '^[a-z]{2,3}(-[a-z]{2,3})?$'),
  curriculum_version text check (curriculum_version is null or length(curriculum_version) <= 60),
  classification_confidence numeric(4,3) check (classification_confidence is null or classification_confidence between 0 and 1),
  classification_evidence jsonb not null default '{}'::jsonb,
  classified_by uuid references public.profiles(id) on delete set null,
  mapping_confidence numeric(4,3) check (mapping_confidence is null or mapping_confidence between 0 and 1),
  duplicate_of uuid references public.document_versions(id) on delete set null,
  replaces_version_id uuid references public.document_versions(id) on delete set null,
  publish_mode text check (publish_mode is null or publish_mode in ('text','link_only')),
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  published_at timestamptz,
  failure_class text,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (document_id, version_no),
  check (grade_min is null or grade_max is null or grade_min <= grade_max),
  constraint document_versions_published_was_approved check (state not in ('verified','indexed','published') or (approved_at is not null and sha256 is not null))
);
create index document_versions_state_idx on public.document_versions(state, updated_at desc);
create index document_versions_sha_idx on public.document_versions(sha256) where sha256 is not null;
create index document_versions_filter_idx on public.document_versions(subject_code, grade_min, grade_max, document_type, academic_year);
create index document_versions_duplicate_idx on public.document_versions(duplicate_of) where duplicate_of is not null;
create index document_versions_replaces_idx on public.document_versions(replaces_version_id) where replaces_version_id is not null;
alter table public.source_documents add constraint source_documents_latest_fk foreign key (latest_version_id) references public.document_versions(id) on delete set null;
alter table public.source_documents add constraint source_documents_published_fk foreign key (published_version_id) references public.document_versions(id) on delete set null;

-- The document's own words, by page and section. Staff only.
create table public.document_passages (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.document_versions(id) on delete cascade,
  ordinal integer not null check (ordinal >= 0),
  kind text not null default 'text' check (kind in ('text','table','question','answer','figure')),
  page_from integer, page_to integer,
  section_path text check (section_path is null or length(section_path) <= 600),
  locator text check (locator is null or length(locator) <= 60),
  content text not null check (length(content) between 1 and 12000),
  flags text[] not null default '{}',
  unique (version_id, ordinal)
);

-- Sentences that state a requirement, copied word for word.
create table public.curriculum_requirements (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.document_versions(id) on delete cascade,
  ordinal integer not null,
  kind text not null check (kind in ('learning_outcome','knowledge','assessment','examination','activity')),
  statement text not null check (length(statement) between 3 and 2000),
  page integer,
  section_path text,
  unique (version_id, ordinal)
);

create table public.curriculum_mappings (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.document_versions(id) on delete cascade,
  topic_label text not null check (length(topic_label) between 2 and 300),
  parent_label text check (parent_label is null or length(parent_label) <= 300),
  page integer,
  competency_id uuid references public.competencies(id) on delete set null,
  subject_code text references public.curriculum_subjects(code),
  grade smallint check (grade between 0 and 12),
  basis text not null check (basis in ('document_heading','competency_title_match','reviewer')),
  confidence numeric(4,3) not null check (confidence between 0 and 1),
  status text not null default 'proposed' check (status in ('proposed','confirmed','rejected')),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index curriculum_mappings_version_idx on public.curriculum_mappings(version_id);
create index curriculum_mappings_competency_idx on public.curriculum_mappings(competency_id) where competency_id is not null;

-- Which memorandum marks which paper. Confirmed only by a person, and only when the details agree.
create table public.exam_memos (
  id uuid primary key default gen_random_uuid(),
  paper_version_id uuid not null references public.document_versions(id) on delete cascade,
  memo_version_id uuid not null references public.document_versions(id) on delete cascade,
  status text not null default 'proposed' check (status in ('proposed','confirmed','rejected')),
  basis jsonb not null default '{}'::jsonb,
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (paper_version_id, memo_version_id),
  check (paper_version_id <> memo_version_id)
);
create index exam_memos_memo_idx on public.exam_memos(memo_version_id);
create unique index exam_memos_one_confirmed on public.exam_memos(paper_version_id) where status = 'confirmed';

-- ---------------------------------------------------------------------------
-- 3. Jobs, history, decisions and changes
-- ---------------------------------------------------------------------------
create table public.ingestion_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('discover','retrieve','process','ocr','antivirus','embed')),
  connector_id uuid not null references public.source_connectors(id) on delete restrict,
  document_id uuid references public.source_documents(id) on delete restrict,
  version_id uuid references public.document_versions(id) on delete restrict,
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed','dead')),
  stage text,
  attempts integer not null default 0,
  max_attempts integer not null default 5 check (max_attempts between 1 and 10),
  run_after timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  trace_id uuid not null default gen_random_uuid(),
  requested_by uuid references public.profiles(id) on delete set null,
  failure_class text,
  failure_reason text,
  stats jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  check (kind = 'discover' or document_id is not null)
);
create index ingestion_jobs_ready_idx on public.ingestion_jobs(run_after) where status in ('queued','failed');
create index ingestion_jobs_running_idx on public.ingestion_jobs(lease_until) where status = 'running';
create index ingestion_jobs_connector_idx on public.ingestion_jobs(connector_id, created_at desc);
create index ingestion_jobs_document_idx on public.ingestion_jobs(document_id);
create index ingestion_jobs_version_idx on public.ingestion_jobs(version_id);
create unique index ingestion_jobs_one_open_discover on public.ingestion_jobs(connector_id) where kind = 'discover' and status in ('queued','running','failed');
create unique index ingestion_jobs_one_open_document on public.ingestion_jobs(kind, document_id) where kind <> 'discover' and status in ('queued','running','failed');

create table public.ingestion_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default clock_timestamp(),
  trace_id uuid,
  job_id uuid,
  connector_id uuid,
  document_id uuid,
  version_id uuid,
  level text not null default 'info' check (level in ('info','warning','error')),
  event text not null,
  from_state text,
  to_state text,
  message text check (message is null or length(message) <= 1000),
  details jsonb not null default '{}'::jsonb,
  duration_ms integer,
  actor_user_id uuid
);
create index ingestion_events_version_idx on public.ingestion_events(version_id, id);
create index ingestion_events_job_idx on public.ingestion_events(job_id, id);
create index ingestion_events_at_idx on public.ingestion_events(at desc);

create table public.content_verifications (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.document_versions(id) on delete restrict,
  decision text not null check (decision in ('approve','reject','correct_classification','reopen','withdraw')),
  decided_by uuid not null,
  note text check (note is null or length(note) <= 4000),
  checks jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index content_verifications_version_idx on public.content_verifications(version_id, created_at desc);

create table public.source_change_events (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.education_sources(id) on delete restrict,
  document_id uuid references public.source_documents(id) on delete restrict,
  version_id uuid references public.document_versions(id) on delete restrict,
  previous_version_id uuid references public.document_versions(id) on delete restrict,
  event_type text not null check (event_type in ('new_publication','revised','replacement','missing_from_source')),
  severity text not null default 'info' check (severity in ('info','notice','important','critical')),
  summary text not null check (length(summary) <= 1000),
  details jsonb not null default '{}'::jsonb,
  affected jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open','reviewed','dismissed')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);
create index source_change_events_status_idx on public.source_change_events(status, created_at desc);
create index source_change_events_document_idx on public.source_change_events(document_id);
create index source_change_events_version_idx on public.source_change_events(version_id);

-- What the AI was given. The question itself is never stored here.
create table public.knowledge_access_logs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid references public.profiles(id) on delete set null,
  capability text not null,
  subject_code text,
  grade smallint,
  version_ids uuid[] not null default '{}',
  chunk_ids uuid[] not null default '{}',
  method text not null check (method in ('hybrid','text','none')),
  latency_ms integer
);
create index knowledge_access_logs_at_idx on public.knowledge_access_logs(at desc);
create index knowledge_access_logs_user_idx on public.knowledge_access_logs(user_id) where user_id is not null;

-- The last time each background worker reported in. Empty until one has really run.
create table public.ingestion_workers (
  name text primary key,
  version text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb
);

-- ---------------------------------------------------------------------------
-- 4. Existing tables gain provenance
-- ---------------------------------------------------------------------------
alter table public.knowledge_sources
  add column if not exists document_version_id uuid references public.document_versions(id) on delete restrict,
  add column if not exists text_access text not null default 'readers' check (text_access in ('readers','ai_only','link_only'));
create unique index knowledge_sources_version_uidx on public.knowledge_sources(document_version_id) where document_version_id is not null;
alter table public.knowledge_chunks
  add column if not exists passage_id uuid references public.document_passages(id) on delete set null,
  add column if not exists page_from integer,
  add column if not exists page_to integer,
  add column if not exists section_path text,
  add column if not exists locator text,
  add column if not exists embedding extensions.vector(1024),
  add column if not exists embedding_model text;
create index knowledge_chunks_passage_idx on public.knowledge_chunks(passage_id) where passage_id is not null;
create index knowledge_chunks_embedding_idx on public.knowledge_chunks using hnsw (embedding extensions.vector_cosine_ops);
alter table public.exam_papers add column if not exists source_version_id uuid references public.document_versions(id) on delete set null;
create unique index exam_papers_source_version_uidx on public.exam_papers(source_version_id) where source_version_id is not null;

-- Text the AI may use but readers may not see stays hidden from them, whatever other policy applies.
create policy knowledge_chunks_hide_ai_only on public.knowledge_chunks as restrictive for select to authenticated
using (exists (select 1 from public.knowledge_sources s where s.id = source_id and s.text_access = 'readers'));

-- An official source can only be published through an approved version.
create or replace function private.leie_guard_knowledge_source()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.document_version_id is not null and new.publication_status = 'published'
     and not exists (select 1 from public.document_versions v where v.id = new.document_version_id and v.approved_at is not null and v.state in ('indexed','published')) then
    raise exception 'An official document is published only after it has been verified.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger knowledge_sources_official_guard before insert or update on public.knowledge_sources
  for each row execute function private.leie_guard_knowledge_source();

alter table public.user_notifications drop constraint if exists user_notifications_notification_type_check;
alter table public.user_notifications add constraint user_notifications_notification_type_check check (notification_type in (
  'guardian_request','guardian_invite_redeemed','guardian_learner_approved','guardian_learner_declined',
  'guardian_connection_revoked','guardian_connection_activated','guardian_connection_rejected',
  'exam_marked','exam_dispute_resolved','content_moderated',
  'family_message','attendance_update','financial_invoice','calendar_event','meeting_update','payment_confirmed',
  'official_source'));

-- ---------------------------------------------------------------------------
-- 5. Access: closed by default. Staff and workers go through functions.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['education_sources','source_connectors','source_pages','curriculum_subjects','source_documents','document_versions','document_passages',
    'curriculum_requirements','curriculum_mappings','exam_memos','ingestion_jobs','ingestion_events','content_verifications','source_change_events',
    'knowledge_access_logs','ingestion_workers'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to service_role', t);
  end loop;
end $$;
grant select on public.curriculum_subjects to authenticated;
create policy curriculum_subjects_read on public.curriculum_subjects for select to authenticated using (true);

create or replace function private.leie_append_only()
returns trigger language plpgsql set search_path = ''
as $$ begin raise exception 'This history cannot be changed.' using errcode = '42501'; end; $$;
create trigger ingestion_events_append_only before update or delete on public.ingestion_events for each row execute function private.leie_append_only();
create trigger content_verifications_append_only before update or delete on public.content_verifications for each row execute function private.leie_append_only();

-- ---------------------------------------------------------------------------
-- 6. Lifecycle
-- ---------------------------------------------------------------------------
create or replace function private.leie_step_allowed(p_from text, p_to text)
returns boolean language sql immutable set search_path = ''
as $$
  select case p_from
    when 'discovered' then p_to in ('retrieval_pending','rejected','archived')
    when 'retrieval_pending' then p_to in ('downloaded','duplicate','retry_pending','processing_failed','rejected')
    when 'downloaded' then p_to in ('quarantined','retry_pending','processing_failed','rejected')
    when 'quarantined' then p_to in ('scanned','rejected','retry_pending','processing_failed')
    when 'scanned' then p_to in ('extracted','rejected','retry_pending','processing_failed')
    when 'extracted' then p_to in ('classified','rejected','retry_pending','processing_failed')
    when 'classified' then p_to in ('curriculum_mapped','rejected','retry_pending','processing_failed')
    when 'curriculum_mapped' then p_to in ('validation_pending','rejected','retry_pending','processing_failed')
    when 'validation_pending' then p_to in ('verified','rejected','archived','quarantined')
    when 'verified' then p_to in ('indexed')
    when 'indexed' then p_to in ('published')
    when 'published' then p_to in ('superseded','archived','rejected')
    when 'retry_pending' then p_to in ('retrieval_pending','downloaded','quarantined','scanned','extracted','classified','curriculum_mapped','processing_failed','rejected')
    when 'processing_failed' then p_to in ('retry_pending','archived','rejected')
    when 'rejected' then p_to in ('validation_pending','archived')
    when 'duplicate' then p_to in ('archived')
    when 'superseded' then p_to in ('archived')
    else false end
$$;

create or replace function private.leie_log(p_job uuid, p_version uuid, p_event text, p_message text default null, p_details jsonb default '{}'::jsonb,
                                            p_level text default 'info', p_from text default null, p_to text default null, p_ms integer default null, p_connector uuid default null)
returns void language sql volatile security definer set search_path = ''
as $$
  insert into public.ingestion_events(trace_id, job_id, connector_id, document_id, version_id, level, event, from_state, to_state, message, details, duration_ms, actor_user_id)
  select j.trace_id, j.id, coalesce(p_connector, j.connector_id, d.connector_id), coalesce(j.document_id, d.id), coalesce(v.id, j.version_id), p_level, p_event, p_from, p_to,
         left(p_message, 1000), coalesce(p_details, '{}'::jsonb), p_ms, auth.uid()
    from (select 1) one
    left join public.ingestion_jobs j on j.id = p_job
    left join public.document_versions v on v.id = p_version
    left join public.source_documents d on d.id = v.document_id
$$;

create or replace function private.leie_move(p_version uuid, p_to text, p_job uuid default null, p_message text default null, p_details jsonb default '{}'::jsonb, p_ms integer default null)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare v_from text;
begin
  select state into v_from from public.document_versions where id = p_version for update;
  if not found then raise exception 'Version not found.' using errcode = 'P0002'; end if;
  if v_from = p_to then return; end if;
  if not private.leie_step_allowed(v_from, p_to) then
    raise exception 'A document cannot go from % to %.', v_from, p_to using errcode = 'P0001';
  end if;
  update public.document_versions set state = p_to, updated_at = now(),
         resume_state = case when p_to = 'retry_pending' and v_from <> 'processing_failed' then v_from when p_to in ('retry_pending','processing_failed') then resume_state else null end
   where id = p_version;
  perform private.leie_log(p_job, p_version, 'state', p_message, p_details, case when p_to in ('processing_failed','rejected') then 'error' when p_to in ('retry_pending','duplicate') then 'warning' else 'info' end, v_from, p_to, p_ms);
end;
$$;

-- One message per person per subject per day; only administrators who look after sources get it.
create or replace function private.leie_notify(p_key text, p_title text, p_body text, p_resource uuid, p_severity text default 'notice')
returns void language sql volatile security definer set search_path = ''
as $$
  insert into public.user_notifications(recipient_user_id, notification_type, title, body, resource_type, resource_id, metadata)
  select a.user_id, 'official_source', left(p_title, 140), left(p_body, 500), 'official_source', p_resource, jsonb_build_object('key', p_key, 'severity', p_severity)
    from public.platform_administrators a
   where a.status = 'active' and (a.role = 'platform_owner' or a.permissions && array['sources:manage','sources:verify'])
     and not exists (select 1 from public.user_notifications n where n.recipient_user_id = a.user_id and n.notification_type = 'official_source'
                       and n.metadata->>'key' = p_key and n.created_at > now() - interval '24 hours')
$$;

-- ---------------------------------------------------------------------------
-- 7. Worker functions (service role only)
-- ---------------------------------------------------------------------------
create or replace function private.leie_job(p_job uuid, p_token uuid)
returns public.ingestion_jobs language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype;
begin
  select * into j from public.ingestion_jobs where id = p_job for update;
  if not found or j.status <> 'running' or j.lease_token is distinct from p_token then
    raise exception 'This job is no longer held by this worker.' using errcode = 'P0001', hint = 'lease_lost';
  end if;
  update public.ingestion_jobs set lease_until = greatest(lease_until, now() + interval '15 minutes') where id = p_job;
  return j;
end;
$$;

create or replace function private.leie_enqueue(p_kind text, p_connector uuid, p_document uuid, p_version uuid, p_after timestamptz default now(), p_by uuid default null)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare v_id uuid;
begin
  insert into public.ingestion_jobs(kind, connector_id, document_id, version_id, run_after, requested_by)
  values (p_kind, p_connector, p_document, p_version, p_after, p_by) on conflict do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from public.ingestion_jobs where kind = p_kind and status in ('queued','running','failed')
       and ((p_kind = 'discover' and connector_id = p_connector) or document_id = p_document) limit 1;
    if p_by is not null then update public.ingestion_jobs set run_after = least(run_after, p_after), requested_by = p_by where id = v_id and status <> 'running'; end if;
  end if;
  return v_id;
end;
$$;

-- Puts a stopped job back in the queue, or retires it after its last attempt.
create or replace function private.leie_stop_job(p_job uuid, p_class text, p_reason text, p_retry boolean, p_wait_seconds integer default null)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype; v_again boolean; v_wait integer; v_state text; v_name text;
begin
  select * into j from public.ingestion_jobs where id = p_job for update;
  v_again := p_retry and j.attempts < j.max_attempts;
  -- 5, 10, 20, 40 minutes ... at most a day, with up to 20% added so retries do not arrive together
  v_wait := least(86400, greatest(coalesce(p_wait_seconds, 0), (300 * power(2, greatest(j.attempts - 1, 0)))::integer));
  v_wait := v_wait + (random() * 0.2 * v_wait)::integer;
  update public.ingestion_jobs set status = case when v_again then 'failed' else 'dead' end, failure_class = p_class, failure_reason = left(p_reason, 1000),
         run_after = now() + make_interval(secs => v_wait), lease_token = null, lease_until = null, finished_at = case when v_again then null else now() end
   where id = p_job;
  perform private.leie_log(p_job, j.version_id, case when v_again then 'job_will_retry' else 'job_dead' end, p_reason,
                           jsonb_build_object('class', p_class, 'attempt', j.attempts, 'wait_seconds', case when v_again then v_wait end), case when v_again then 'warning' else 'error' end);
  if j.kind in ('retrieve','process') and j.version_id is not null then
    select state into v_state from public.document_versions where id = j.version_id;
    if v_again and private.leie_step_allowed(v_state, 'retry_pending') then perform private.leie_move(j.version_id, 'retry_pending', p_job, p_reason);
    elsif not v_again and private.leie_step_allowed(v_state, 'processing_failed') then perform private.leie_move(j.version_id, 'processing_failed', p_job, p_reason); end if;
    update public.document_versions set failure_class = p_class, failure_reason = left(p_reason, 1000) where id = j.version_id;
  elsif j.kind = 'ocr' and not v_again then
    perform private.leie_move(j.version_id, 'processing_failed', p_job, 'The scanned pages could not be read.') from public.document_versions where id = j.version_id and state = 'scanned';
    update public.document_versions set failure_class = p_class, failure_reason = left(p_reason, 1000) where id = j.version_id;
  end if;
  if not v_again and j.kind <> 'discover' then
    select title into v_name from public.source_documents where id = j.document_id;
    perform private.leie_notify('dead:' || j.connector_id, 'A document could not be processed', format('%s: %s', left(v_name, 200), left(p_reason, 250)), j.id, 'important');
  end if;
  return case when v_again then 'failed' else 'dead' end;
end;
$$;

-- The heartbeat: picks up what is due and hands out work, never more than asked for.
create or replace function public.leie_claim_jobs(p_worker text, p_kinds text[], p_limit integer default 5, p_details jsonb default '{}'::jsonb, p_lease_minutes integer default 20)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare r record; v_out jsonb := '[]'::jsonb; v_room integer;
begin
  insert into public.ingestion_workers(name, version, details) values (left(p_worker, 80), p_details->>'version', p_details)
  on conflict (name) do update set last_seen_at = now(), version = excluded.version, details = excluded.details;

  -- A worker that stopped half way gives its job back.
  for r in select id from public.ingestion_jobs where status = 'running' and lease_until < now() for update skip locked loop
    perform private.leie_stop_job(r.id, 'interrupted', 'The worker stopped before finishing. The job will continue from its last saved step.', true);
  end loop;

  if 'discover' = any(p_kinds) then
    for r in select c.id from public.source_connectors c join public.education_sources s on s.id = c.source_id
              where c.enabled and s.enabled and s.automated_access <> 'refused' and c.kind <> 'manual' and c.next_check_at <= now() for update of c skip locked loop
      perform private.leie_enqueue('discover', r.id, null, null);
      update public.source_connectors set next_check_at = now() + make_interval(mins => interval_minutes) where id = r.id;
    end loop;
  end if;
  if 'retrieve' = any(p_kinds) then
    for r in select c.id, c.max_open_jobs from public.source_connectors c join public.education_sources s on s.id = c.source_id
              where c.enabled and s.enabled and s.automated_access <> 'refused' and s.download <> 'refused' loop
      select r.max_open_jobs - count(*) into v_room from public.ingestion_jobs where connector_id = r.id and kind = 'retrieve' and status in ('queued','running','failed');
      if v_room > 0 then
        perform private.leie_move(x.vid, 'retrieval_pending'), private.leie_enqueue('retrieve', r.id, x.id, x.vid)
           from (select d.id, v.id vid from public.source_documents d join public.document_versions v on v.id = d.latest_version_id
                  where d.connector_id = r.id and v.state = 'discovered' order by d.first_seen_at, d.id limit v_room) x;
        perform private.leie_enqueue('retrieve', r.id, x.id, null)
           from (select d.id from public.source_documents d where d.connector_id = r.id and d.next_check_at <= now() and d.missing_since is null order by d.next_check_at limit v_room) x;
      end if;
    end loop;
  end if;
  -- A document left between steps with nobody working on it goes back in the queue.
  if 'process' = any(p_kinds) then
    perform private.leie_enqueue('process', d.connector_id, d.id, v.id) from public.document_versions v join public.source_documents d on d.latest_version_id = v.id
      where v.state in ('quarantined','scanned','extracted','classified','curriculum_mapped') and v.updated_at < now() - interval '30 minutes'
        and not exists (select 1 from public.ingestion_jobs x where x.version_id = v.id and x.kind in ('process','ocr') and x.status in ('queued','running','failed'));
  end if;

  for r in
    with ready as (
      select j.id from public.ingestion_jobs j join public.source_connectors c on c.id = j.connector_id join public.education_sources s on s.id = c.source_id
       where j.status in ('queued','failed') and j.run_after <= now() and j.kind = any(p_kinds)
         and (j.kind not in ('discover','retrieve') or (s.enabled and s.automated_access <> 'refused' and (j.kind = 'discover' or s.download <> 'refused') and (c.enabled or j.requested_by is not null)))
       order by (j.requested_by is not null) desc, case j.kind when 'discover' then 0 when 'process' then 1 else 2 end, j.run_after
       limit least(greatest(p_limit, 0), 50) for update of j skip locked)
    update public.ingestion_jobs j set status = 'running', attempts = j.attempts + 1, lease_token = gen_random_uuid(), stage = null,
           lease_until = now() + make_interval(mins => least(greatest(p_lease_minutes, 1), 360)), started_at = coalesce(j.started_at, now())
      from ready where j.id = ready.id returning j.*
  loop
    if r.version_id is not null then
      perform private.leie_move(v.id, v.resume_state, r.id, 'Trying again.') from public.document_versions v where v.id = r.version_id and v.state = 'retry_pending' and v.resume_state is not null;
    end if;
    perform private.leie_log(r.id, r.version_id, 'job_started', null, jsonb_build_object('kind', r.kind, 'attempt', r.attempts, 'worker', left(p_worker, 80)));
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'id', r.id, 'token', r.lease_token, 'kind', r.kind, 'attempt', r.attempts, 'max_attempts', r.max_attempts, 'trace_id', r.trace_id,
      'connector', (select to_jsonb(c) - 'last_error' from public.source_connectors c where c.id = r.connector_id),
      'source', (select jsonb_build_object('id', s.id, 'code', s.code, 'name', s.name, 'authority', s.authority, 'download', s.download) from public.source_connectors c join public.education_sources s on s.id = c.source_id where c.id = r.connector_id),
      'document', (select to_jsonb(d) from public.source_documents d where d.id = r.document_id),
      'version', (select to_jsonb(v) from public.document_versions v where v.id = r.version_id)));
  end loop;
  return v_out;
end;
$$;

create or replace function public.leie_version(p_job uuid, p_token uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token);
begin return (select to_jsonb(v) from public.document_versions v where v.id = j.version_id); end;
$$;
create or replace function public.leie_known_pages(p_job uuid, p_token uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token);
begin return (select coalesce(jsonb_object_agg(p.url, jsonb_build_object('etag', p.etag, 'last_modified', p.last_modified, 'links', p.links)), '{}'::jsonb) from public.source_pages p where p.connector_id = j.connector_id); end;
$$;
create or replace function public.leie_job_stats(p_job uuid, p_token uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token);
begin return j.stats; end;
$$;

create or replace function public.leie_finish_job(p_job uuid, p_token uuid, p_stats jsonb default '{}'::jsonb)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token);
begin
  update public.ingestion_jobs set status = 'succeeded', finished_at = now(), lease_token = null, lease_until = null, failure_class = null, failure_reason = null,
         stats = j.stats || coalesce(p_stats, '{}'::jsonb) where id = p_job;
  perform private.leie_log(p_job, j.version_id, 'job_succeeded', null, p_stats, 'info', null, null, (extract(epoch from clock_timestamp() - j.started_at) * 1000)::bigint::integer);
end;
$$;

create or replace function public.leie_fail_job(p_job uuid, p_token uuid, p_class text, p_reason text, p_retry boolean, p_wait_seconds integer default null)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token); v_status text; c public.source_connectors%rowtype;
begin
  v_status := private.leie_stop_job(p_job, left(p_class, 60), coalesce(nullif(p_reason, ''), 'No reason was given.'), p_retry, p_wait_seconds);
  if j.kind = 'discover' then
    update public.source_connectors set consecutive_failures = consecutive_failures + 1, last_checked_at = now(), last_error_class = left(p_class, 60), last_error = left(p_reason, 1000), updated_at = now(),
           health = case when p_class in ('blocked','robots_refused','captcha','sign_in_required') then 'blocked' when p_class in ('unreachable','timeout','server_error','bad_certificate') then 'unreachable' else 'degraded' end
     where id = j.connector_id returning * into c;
    if v_status = 'dead' then
      perform private.leie_notify('connector:' || c.id, 'A source could not be checked', format('%s: %s Documents already verified stay available.', c.name, left(p_reason, 300)), c.id, 'important');
    end if;
  end if;
  return v_status;
end;
$$;

-- Saves one look at a source: pages read, documents found, documents that have gone.
-- A large list arrives in parts. Pages, health and "no longer listed" wait for the last part, so a check that
-- stops half way is simply done again.
create or replace function public.leie_save_discovery(p_job uuid, p_token uuid, p_pages jsonb, p_documents jsonb, p_complete boolean, p_last boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token); c public.source_connectors%rowtype; x jsonb; v_doc uuid; v_ver uuid; v_new integer := 0; v_all integer; v_gone integer := 0; v_old text; r record;
begin
  select * into c from public.source_connectors where id = j.connector_id for update;
  if jsonb_array_length(p_documents) > 1000 then raise exception 'Too many documents in one part.' using errcode = '22023'; end if;
  insert into public.source_pages(connector_id, url, etag, last_modified, links_sha256, links, last_status)
  select c.id, p->>'url', p->>'etag', p->>'last_modified', p->>'links_sha256', coalesce(p->'links', '[]'::jsonb), (p->>'status')::integer from jsonb_array_elements(p_pages) p
  on conflict (connector_id, url) do update set etag = excluded.etag, last_modified = excluded.last_modified, last_status = excluded.last_status, checked_at = now(),
     links_sha256 = excluded.links_sha256, links = excluded.links;
  for x in select e from jsonb_array_elements(p_documents) e loop
    v_doc := null;
    select id, title into v_doc, v_old from public.source_documents where url = x->>'url';
    if v_doc is null then
      insert into public.source_documents(source_id, connector_id, url, title, found_on_url, link_context)
      values (c.source_id, c.id, x->>'url', left(coalesce(nullif(btrim(x->>'title'), ''), 'Untitled document'), 400), x->>'found_on', left(x->>'context', 1000)) returning id into v_doc;
      insert into public.document_versions(document_id, version_no) values (v_doc, 1) returning id into v_ver;
      update public.source_documents set latest_version_id = v_ver where id = v_doc;
      perform private.leie_log(p_job, v_ver, 'state', 'Found on the source.', jsonb_build_object('found_on', x->>'found_on'), 'info', null, 'discovered');
      insert into public.source_change_events(source_id, document_id, version_id, event_type, summary)
      values (c.source_id, v_doc, v_ver, 'new_publication', left('New publication found: ' || (x->>'title'), 1000));
      v_new := v_new + 1;
    else
      update public.source_documents set last_seen_at = now(), missing_since = null, link_context = left(x->>'context', 1000),
             -- a changed link text is a hint that the file changed: look at it now rather than on its usual day
             title = left(coalesce(nullif(btrim(x->>'title'), ''), title), 400),
             next_check_at = case when v_old is distinct from left(nullif(btrim(x->>'title'), ''), 400) and next_check_at is not null then now() else next_check_at end
       where id = v_doc and connector_id = c.id;
    end if;
  end loop;
  if not p_last then return jsonb_build_object('new', v_new, 'missing', 0, 'seen', jsonb_array_length(p_documents)); end if;
  -- Only a complete look can say that something has gone. Verified copies stay available either way.
  if p_complete then
    for r in update public.source_documents d set missing_since = now()
              where d.connector_id = c.id and d.missing_since is null and d.found_on_url is not null and d.last_seen_at < j.started_at
                and not exists (select 1 from jsonb_array_elements(p_documents) e where e->>'url' = d.url) returning d.* loop
      insert into public.source_change_events(source_id, document_id, version_id, event_type, severity, summary)
      values (c.source_id, r.id, r.latest_version_id, 'missing_from_source', 'notice', left('No longer listed by the source: ' || r.title, 1000));
      v_gone := v_gone + 1;
    end loop;
  end if;
  update public.source_connectors set health = case when p_complete then 'connected' else 'degraded' end, last_checked_at = now(), last_success_at = now(), consecutive_failures = 0,
         last_error = case when p_complete then null else 'Some pages could not be read in the last check.' end, last_error_class = case when p_complete then null else 'partial' end, updated_at = now() where id = c.id;
  v_all := (select count(*) from public.source_documents where connector_id = c.id and first_seen_at >= j.started_at);
  if v_all > 0 then perform private.leie_notify('new:' || c.id || ':' || current_date, 'New official publications', format('%s: %s new %s found.', c.name, v_all, case when v_all = 1 then 'document' else 'documents' end), c.id, 'notice'); end if;
  return jsonb_build_object('new', v_new, 'missing', v_gone, 'seen', jsonb_array_length(p_documents));
end;
$$;

-- Records a retrieval. The worker has already stored the file under original_key.
create or replace function public.leie_save_download(p_job uuid, p_token uuid, p_file jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token); d public.source_documents%rowtype; v public.document_versions%rowtype; c public.source_connectors%rowtype; v_last public.document_versions%rowtype; v_dup uuid; v_next timestamptz;
begin
  select * into d from public.source_documents where id = j.document_id for update;
  select * into c from public.source_connectors where id = d.connector_id;
  select * into v_last from public.document_versions where id = d.latest_version_id;
  v_next := case when c.kind = 'manual' then null else now() + make_interval(days => c.recheck_days, mins => (random() * 720)::integer) end;
  update public.source_documents set next_check_at = v_next, etag = coalesce(p_file->>'etag', etag), last_modified = coalesce(p_file->>'last_modified', last_modified) where id = d.id;
  if coalesce((p_file->>'not_modified')::boolean, false) or (v_last.sha256 is not null and v_last.sha256 = p_file->>'sha256') then
    perform private.leie_log(p_job, v_last.id, 'unchanged', 'The source still serves the same file.');
    return jsonb_build_object('outcome', 'unchanged', 'version_id', v_last.id);
  end if;
  if p_file->>'sha256' is null or p_file->>'original_key' is null then raise exception 'A retrieval needs a hash and a stored file.' using errcode = '22023'; end if;
  if v_last.sha256 is null then v := v_last;
  else
    insert into public.document_versions(document_id, version_no, state) values (d.id, v_last.version_no + 1, 'retrieval_pending') returning * into v;
    perform private.leie_log(p_job, v.id, 'state', 'The source now serves a different file.', jsonb_build_object('previous_version', v_last.id), 'info', null, 'retrieval_pending');
    update public.source_documents set latest_version_id = v.id where id = d.id;
  end if;
  update public.ingestion_jobs set version_id = v.id where id = p_job;
  update public.document_versions set sha256 = p_file->>'sha256', byte_size = (p_file->>'byte_size')::bigint, declared_type = left(p_file->>'declared_type', 200), detected_type = p_file->>'detected_type',
         original_filename = left(p_file->>'filename', 300), original_key = p_file->>'original_key', retrieved_at = now(), retrieved_from = left(p_file->>'final_url', 2000), etag = p_file->>'etag', last_modified = p_file->>'last_modified',
         failure_class = null, failure_reason = null where id = v.id;
  select x.id into v_dup from public.document_versions x where x.sha256 = p_file->>'sha256' and x.document_id <> d.id and x.state not in ('duplicate','rejected','archived') order by x.created_at limit 1;
  if v_dup is not null then
    update public.document_versions set duplicate_of = v_dup where id = v.id;
    perform private.leie_move(v.id, 'duplicate', p_job, 'The same file is already held from another address.', jsonb_build_object('duplicate_of', v_dup));
    return jsonb_build_object('outcome', 'duplicate', 'version_id', v.id, 'duplicate_of', v_dup);
  end if;
  perform private.leie_move(v.id, 'downloaded', p_job, 'Retrieved and stored.', jsonb_build_object('sha256', p_file->>'sha256', 'byte_size', p_file->'byte_size'), (p_file->>'duration_ms')::integer);
  perform private.leie_move(v.id, 'quarantined', p_job, 'Held for safety checks.');
  perform private.leie_enqueue('process', d.connector_id, d.id, v.id);
  perform private.leie_enqueue('antivirus', d.connector_id, d.id, v.id);
  return jsonb_build_object('outcome', case when v.version_no = 1 then 'new' else 'changed' end, 'version_id', v.id);
end;
$$;

create or replace function public.leie_save_scan(p_job uuid, p_token uuid, p_scan jsonb)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token);
begin
  update public.document_versions set safety_scan = p_scan where id = j.version_id;
  if (p_scan->>'safe')::boolean is not true then
    perform private.leie_move(j.version_id, 'rejected', p_job, 'Failed the safety check.', p_scan);
    update public.document_versions set failure_class = 'unsafe_file', failure_reason = left(p_scan->>'summary', 1000) where id = j.version_id;
    perform private.leie_notify('unsafe:' || j.version_id, 'A retrieved file was unsafe', 'It was rejected and will not be processed: ' || left(coalesce(p_scan->>'summary', ''), 300), j.version_id, 'critical');
    return 'rejected';
  end if;
  perform private.leie_move(j.version_id, 'scanned', p_job, 'Passed the file safety check.', p_scan);
  return 'scanned';
end;
$$;

-- Antivirus runs on its own. A hit withdraws the document at any stage.
create or replace function public.leie_save_antivirus(p_job uuid, p_token uuid, p_result jsonb)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token); v_state text;
begin
  if j.kind <> 'antivirus' or jsonb_typeof(p_result->'clean') <> 'boolean' then raise exception 'Not an antivirus result.' using errcode = '22023'; end if;
  update public.document_versions set antivirus = p_result || jsonb_build_object('at', now()) where id = j.version_id returning state into v_state;
  perform private.leie_log(p_job, j.version_id, 'antivirus', null, p_result, case when (p_result->>'clean')::boolean then 'info' else 'error' end);
  if not (p_result->>'clean')::boolean then
    update public.knowledge_sources set publication_status = 'archived', updated_at = now() where document_version_id = j.version_id;
    if private.leie_step_allowed(v_state, 'rejected') then perform private.leie_move(j.version_id, 'rejected', p_job, 'The antivirus scan found a threat.', p_result); end if;
    update public.source_documents set published_version_id = null where published_version_id = j.version_id;
    perform private.leie_notify('virus:' || j.version_id, 'The antivirus scan found a threat', 'The document was withdrawn: ' || left(coalesce(p_result->>'signature', ''), 300), j.version_id, 'critical');
    return 'rejected';
  end if;
  return 'clean';
end;
$$;

-- The worker found pages with no text. Reading them is a separate job for the OCR runner.
create or replace function public.leie_request_ocr(p_job uuid, p_token uuid, p_pages integer[])
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token); v_id uuid;
begin
  v_id := private.leie_enqueue('ocr', j.connector_id, j.document_id, j.version_id);
  update public.ingestion_jobs set stats = jsonb_build_object('pages', to_jsonb(p_pages)) where id = v_id;
  perform private.leie_log(p_job, j.version_id, 'ocr_requested', null, jsonb_build_object('pages', to_jsonb(p_pages)));
end;
$$;

create or replace function public.leie_save_ocr(p_job uuid, p_token uuid, p_key text, p_stats jsonb)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token);
begin
  if j.kind <> 'ocr' then raise exception 'Not an OCR job.' using errcode = '22023'; end if;
  update public.document_versions set page_summary = jsonb_build_object('ocr_key', p_key) where id = j.version_id;
  perform private.leie_log(p_job, j.version_id, 'ocr_read', null, p_stats);
  perform private.leie_enqueue('process', j.connector_id, j.document_id, j.version_id);
end;
$$;

create or replace function public.leie_save_extraction(p_job uuid, p_token uuid, p_x jsonb)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token); v_dup uuid;
begin
  if coalesce(jsonb_array_length(p_x->'passages'), 0) = 0 then raise exception 'Nothing was extracted.' using errcode = '22023'; end if;
  if jsonb_array_length(p_x->'passages') > 20000 then raise exception 'Too many passages.' using errcode = '22023'; end if;
  delete from public.document_passages where version_id = j.version_id;  -- a retry replaces its own half-finished work
  insert into public.document_passages(version_id, ordinal, kind, page_from, page_to, section_path, locator, content, flags)
  select j.version_id, (o - 1)::integer, coalesce(p->>'kind', 'text'), (p->>'page_from')::integer, (p->>'page_to')::integer, left(p->>'section', 600), left(p->>'locator', 60), p->>'content',
         coalesce((select array_agg(f) from jsonb_array_elements_text(p->'flags') f), '{}')
    from jsonb_array_elements(p_x->'passages') with ordinality as t(p, o);
  select x.id into v_dup from public.document_versions x join public.document_versions me on me.id = j.version_id
   where x.text_sha256 = p_x->>'text_sha256' and x.document_id <> me.document_id and x.state not in ('duplicate','rejected','archived') order by x.created_at limit 1;
  update public.document_versions set extraction_method = p_x->>'method', extracted_key = p_x->>'extracted_key', page_count = (p_x->>'page_count')::integer, text_chars = (p_x->>'text_chars')::integer,
         text_sha256 = p_x->>'text_sha256', extraction_quality = (p_x->>'quality')::numeric, page_summary = coalesce(p_x->'pages', '[]'::jsonb), duplicate_of = v_dup,
         quality_flags = coalesce((select array_agg(f) from jsonb_array_elements_text(p_x->'flags') f), '{}') || case when v_dup is null then '{}'::text[] else array['same_text_as_another_document'] end
   where id = j.version_id;
  perform private.leie_move(j.version_id, 'extracted', p_job, null, jsonb_build_object('method', p_x->>'method', 'quality', p_x->'quality', 'pages', p_x->'page_count', 'passages', jsonb_array_length(p_x->'passages')), (p_x->>'duration_ms')::integer);
  return 'extracted';
end;
$$;

create or replace function public.leie_save_classification(p_job uuid, p_token uuid, p_c jsonb)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token);
begin
  update public.document_versions set document_type = coalesce(p_c->>'document_type', 'other'), subject_code = p_c->>'subject', grade_min = (p_c->>'grade_min')::smallint, grade_max = (p_c->>'grade_max')::smallint,
         academic_year = (p_c->>'year')::smallint, exam_session = p_c->>'session', paper_number = (p_c->>'paper')::smallint, language_code = p_c->>'language', curriculum_version = p_c->>'curriculum_version',
         classification_confidence = (p_c->>'confidence')::numeric, classification_evidence = coalesce(p_c->'evidence', '{}'::jsonb)
   where id = j.version_id and classified_by is null;
  perform private.leie_move(j.version_id, 'classified', p_job, null, p_c - 'evidence');
end;
$$;

-- The version to compare with: the last one held for this address, or the edition this one appears to replace.
create or replace function public.leie_comparison_base(p_job uuid, p_token uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token); v public.document_versions%rowtype; b public.document_versions%rowtype; v_rel text := 'revised';
begin
  select * into v from public.document_versions where id = j.version_id;
  select x.* into b from public.document_versions x where x.document_id = v.document_id and x.version_no < v.version_no and exists (select 1 from public.document_passages p where p.version_id = x.id) order by x.version_no desc limit 1;
  if b.id is null and v.document_type in ('curriculum_statement','curriculum_policy','curriculum_amendment','teaching_plan','exam_guideline') and v.subject_code is not null and v.academic_year is not null then
    select x.* into b from public.document_versions x join public.source_documents d on d.id = x.document_id join public.source_documents me on me.id = v.document_id
     where d.source_id = me.source_id and x.id <> v.id and x.document_type = v.document_type and x.subject_code = v.subject_code and x.grade_min is not distinct from v.grade_min and x.grade_max is not distinct from v.grade_max
       and x.language_code is not distinct from v.language_code and x.academic_year < v.academic_year and x.state in ('validation_pending','published') order by x.academic_year desc limit 1;
    v_rel := 'replacement';
  end if;
  if b.id is null then return null; end if;
  return jsonb_build_object('version_id', b.id, 'relation', v_rel, 'academic_year', b.academic_year,
    'passages', (select jsonb_agg(jsonb_build_object('section', p.section_path, 'page_from', p.page_from, 'content', p.content, 'kind', p.kind) order by p.ordinal) from public.document_passages p where p.version_id = b.id),
    'requirements', (select coalesce(jsonb_agg(r.statement order by r.ordinal), '[]'::jsonb) from public.curriculum_requirements r where r.version_id = b.id));
end;
$$;

-- What in Learnora rests on a document: counted from real links, never guessed.
create or replace function private.leie_affected(p_version uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with v as (select v.*, d.url from public.document_versions v join public.source_documents d on d.id = v.document_id where v.id = p_version),
  comp as (select distinct m.competency_id id from public.curriculum_mappings m where m.competency_id is not null and m.status <> 'rejected'
             and m.version_id in (select id from v union select x.id from public.document_versions x join v on x.document_id = v.document_id or x.id = v.replaces_version_id)
           union select c.id from public.competencies c join public.competency_frameworks f on f.id = c.framework_id join v on f.source_url = v.url)
  select jsonb_build_object(
    'grades', (select case when grade_min is null then '[]'::jsonb else (select jsonb_agg(g) from generate_series(grade_min::integer, grade_max::integer) g) end from v),
    'subject', (select s.name from v join public.curriculum_subjects s on s.code = v.subject_code),
    'topics', (select coalesce(jsonb_agg(c.title order by c.title), '[]'::jsonb) from (select c.title from public.competencies c join comp on comp.id = c.id limit 100) c),
    'frameworks', (select count(distinct c.framework_id) from public.competencies c join comp on comp.id = c.id),
    'lessons', (select count(distinct o.lesson_id) from public.learning_objectives o join comp on comp.id = o.competency_id where o.lesson_id is not null),
    'practice_questions', (select count(distinct q.question_id) from public.question_competencies q join comp on comp.id = q.competency_id),
    'exam_questions', (select count(*) from public.exam_paper_items i join comp on comp.id = i.competency_id),
    'ai_answers_citing', (select count(*) from public.knowledge_access_logs l, v where l.version_ids && (select array_agg(x.id) from public.document_versions x where x.document_id = v.document_id or x.id = v.replaces_version_id)))
$$;

create or replace function public.leie_save_mapping(p_job uuid, p_token uuid, p_m jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token); v public.document_versions%rowtype; d public.source_documents%rowtype; v_change jsonb := p_m->'change'; v_sev text; v_memos integer; v_sub text;
begin
  select * into v from public.document_versions where id = j.version_id for update;
  select * into d from public.source_documents where id = v.document_id;
  delete from public.curriculum_requirements where version_id = v.id;
  insert into public.curriculum_requirements(version_id, ordinal, kind, statement, page, section_path)
  select v.id, (o - 1)::integer, r->>'kind', left(r->>'statement', 2000), (r->>'page')::integer, left(r->>'section', 600) from jsonb_array_elements(coalesce(p_m->'requirements', '[]'::jsonb)) with ordinality t(r, o);
  delete from public.curriculum_mappings where version_id = v.id and status = 'proposed';
  insert into public.curriculum_mappings(version_id, topic_label, parent_label, page, subject_code, grade, basis, confidence)
  select v.id, left(t->>'label', 300), left(t->>'parent', 300), (t->>'page')::integer, v.subject_code, case when v.grade_min = v.grade_max then v.grade_min end, 'document_heading', (t->>'confidence')::numeric
    from jsonb_array_elements(coalesce(p_m->'topics', '[]'::jsonb)) t;
  -- Link to existing topics only where the title is the same and the framework is for this subject.
  select name into v_sub from public.curriculum_subjects where code = v.subject_code;
  insert into public.curriculum_mappings(version_id, topic_label, page, competency_id, subject_code, grade, basis, confidence)
  select distinct on (c.id) v.id, c.title, m.page, c.id, v.subject_code, m.grade, 'competency_title_match', 0.8
    from public.curriculum_mappings m join public.competencies c on lower(regexp_replace(c.title, '[^[:alnum:]]+', ' ', 'g')) = lower(regexp_replace(m.topic_label, '[^[:alnum:]]+', ' ', 'g'))
    join public.competency_frameworks f on f.id = c.framework_id and f.status = 'published' and f.organisation_id is null and lower(f.subject) = lower(v_sub)
   where m.version_id = v.id and m.basis = 'document_heading'
     and not exists (select 1 from public.curriculum_mappings y where y.version_id = v.id and y.competency_id = c.id);
  update public.document_versions set mapping_confidence = (p_m->>'confidence')::numeric, replaces_version_id = case when v_change->>'relation' = 'replacement' then (v_change->>'base')::uuid end where id = v.id;
  perform private.leie_move(v.id, 'curriculum_mapped', p_job, null, jsonb_build_object('topics', jsonb_array_length(coalesce(p_m->'topics', '[]'::jsonb)), 'requirements', jsonb_array_length(coalesce(p_m->'requirements', '[]'::jsonb))));

  -- Papers and memoranda: proposed only when every identifying detail is known and equal.
  if v.document_type in ('question_paper','memorandum') then
    insert into public.exam_memos(paper_version_id, memo_version_id, basis)
    select case when v.document_type = 'question_paper' then v.id else x.id end, case when v.document_type = 'memorandum' then v.id else x.id end,
           jsonb_build_object('matched_on', array['source','subject','grade','year','session','paper'], 'languages', array[v.language_code, x.language_code])
      from public.document_versions x join public.source_documents xd on xd.id = x.document_id and xd.latest_version_id = x.id and xd.source_id = d.source_id
     where x.document_type = case when v.document_type = 'question_paper' then 'memorandum' else 'question_paper' end
       and x.subject_code = v.subject_code and x.grade_min = v.grade_min and x.grade_max = v.grade_max and x.academic_year = v.academic_year and x.exam_session = v.exam_session and x.paper_number = v.paper_number
       and (x.language_code is null or v.language_code is null or x.language_code like '%-%' or v.language_code like '%-%' or x.language_code = v.language_code)
       and x.state not in ('rejected','duplicate','archived','superseded')
    on conflict do nothing;
    get diagnostics v_memos = row_count;
  end if;

  if v_change is not null and jsonb_typeof(v_change) = 'object' then
    v_sev := case when coalesce((v_change->>'text_changed')::boolean, true) is false then 'info'
                  when v.document_type in ('curriculum_statement','curriculum_policy','curriculum_amendment','exam_guideline') and (v_change->'counts'->>'requirements')::integer > 0 then 'critical'
                  when v.document_type in ('curriculum_statement','curriculum_policy','curriculum_amendment','exam_guideline','teaching_plan') then 'important' else 'notice' end;
    if not exists (select 1 from public.source_change_events e where e.version_id = v.id and e.previous_version_id = (v_change->>'base')::uuid) then
      insert into public.source_change_events(source_id, document_id, version_id, previous_version_id, event_type, severity, summary, details, affected)
      values (d.source_id, d.id, v.id, (v_change->>'base')::uuid, v_change->>'relation', v_sev, left(v_change->>'summary', 1000), v_change - 'summary', private.leie_affected(v.id));
      if v_sev in ('important','critical') then perform private.leie_notify('change:' || v.id, 'An official document has changed', left(d.title, 200) || ': ' || left(v_change->>'summary', 250), v.id, v_sev); end if;
    end if;
  end if;
  perform private.leie_move(v.id, 'validation_pending', p_job, 'Waiting for a person to check it.');
  perform private.leie_notify('verify:' || current_date, 'Official documents need checking', 'New documents are waiting in the Source Intelligence Centre.', v.id, 'notice');
  return jsonb_build_object('memo_matches', coalesce(v_memos, 0));
end;
$$;

create or replace function public.leie_chunks_to_embed(p_job uuid, p_token uuid, p_limit integer default 50)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'text', concat_ws(E'\n', x.section_path, x.content))), '[]'::jsonb)
    from (select c.* from public.knowledge_chunks c join public.knowledge_sources s on s.id = c.source_id
           where s.document_version_id = j.version_id and s.publication_status = 'published' and c.embedding is null order by c.chunk_index limit least(greatest(p_limit, 1), 100)) x);
end;
$$;
create or replace function public.leie_save_embeddings(p_job uuid, p_token uuid, p_model text, p_items jsonb)
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype := private.leie_job(p_job, p_token); v_n integer;
begin
  update public.knowledge_chunks c set embedding = (i->>'embedding')::extensions.vector(1024), embedding_model = left(p_model, 120)
    from jsonb_array_elements(p_items) i, public.knowledge_sources s
   where c.id = (i->>'id')::uuid and s.id = c.source_id and s.document_version_id = j.version_id;
  get diagnostics v_n = row_count;
  update public.ingestion_jobs set stats = stats || jsonb_build_object('embedded', coalesce((stats->>'embedded')::integer, 0) + v_n) where id = p_job;
  return v_n;
end;
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'leie\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;
