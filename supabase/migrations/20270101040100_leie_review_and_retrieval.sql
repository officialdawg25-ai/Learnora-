-- Learnora Education Intelligence Engine (LEIE), part 2: review, publication, search and the
-- Source Intelligence Centre's functions. Additive. Every control in the admin screen calls one of these.
--
-- Permissions (public.platform_administrators.permissions; a platform_owner has them all):
--   sources:view    read the Source Intelligence Centre
--   sources:manage  connectors, schedules, retries, recorded terms of use
--   sources:verify  correct, approve, reject or withdraw documents; confirm memoranda and topics

create or replace function private.leie_can(p_need text)
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not (private.has_platform_permission(auth.uid(), p_need)
     or (p_need = 'sources:view' and (private.has_platform_permission(auth.uid(), 'sources:manage') or private.has_platform_permission(auth.uid(), 'sources:verify')))) then
    raise exception 'You do not have permission to do this (%).', p_need using errcode = '42501';
  end if;
end;
$$;

create or replace function private.leie_audit(p_action text, p_type text, p_id uuid, p_meta jsonb default '{}'::jsonb)
returns void language sql volatile security definer set search_path = ''
as $$ insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata) values (auth.uid(), p_action, p_type, p_id, coalesce(p_meta, '{}'::jsonb)) $$;

create or replace function private.leie_citation(p_version uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('version_id', v.id, 'institution', s.authority, 'title', d.title, 'document_type', v.document_type, 'year', v.academic_year, 'subject', cs.name, 'subject_code', v.subject_code,
    'grade_min', v.grade_min, 'grade_max', v.grade_max, 'session', v.exam_session, 'paper', v.paper_number, 'language', v.language_code, 'curriculum_version', v.curriculum_version,
    'url', d.url, 'attribution', s.attribution, 'version_no', v.version_no, 'retrieved_on', v.retrieved_at::date, 'verified_on', v.approved_at::date, 'status', v.state)
  from public.document_versions v join public.source_documents d on d.id = v.document_id join public.education_sources s on s.id = d.source_id left join public.curriculum_subjects cs on cs.code = v.subject_code
  where v.id = p_version
$$;

-- Makes the search index match what the institution's recorded terms allow for this version.
create or replace function private.leie_set_publication(p_version uuid)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare v public.document_versions%rowtype; d public.source_documents%rowtype; s public.education_sources%rowtype; v_src uuid; v_access text;
begin
  select * into v from public.document_versions where id = p_version;
  select * into d from public.source_documents where id = v.document_id;
  select * into s from public.education_sources where id = d.source_id;
  v_access := case when s.internal_processing <> 'permitted' or s.needs_licence then 'link_only' when s.learner_text = 'permitted' then 'readers' when s.ai_grounding = 'permitted' then 'ai_only' else 'link_only' end;
  select id into v_src from public.knowledge_sources where document_version_id = v.id;
  if v_src is null then
    insert into public.knowledge_sources(title, source_type, source_url, access_scope, publication_status, language_code, created_by, document_version_id, text_access)
    values (left(d.title, 200), case when v.document_type like 'curriculum%' or v.document_type in ('teaching_plan','exam_guideline') then 'curriculum' else 'public_reference' end, d.url, 'public', 'draft',
            coalesce(split_part(v.language_code, '-', 1), 'en'), v.approved_by, v.id, v_access) returning id into v_src;
  else
    update public.knowledge_sources set text_access = v_access, updated_at = now() where id = v_src;
  end if;
  if v_access = 'link_only' then
    delete from public.knowledge_chunks where source_id = v_src;  -- the index copy only; the archive keeps the passages
  elsif not exists (select 1 from public.knowledge_chunks where source_id = v_src) then
    insert into public.knowledge_chunks(source_id, chunk_index, content, language_code, passage_id, page_from, page_to, section_path, locator)
    select v_src, p.ordinal, p.content, coalesce(split_part(v.language_code, '-', 1), 'en'), p.id, p.page_from, p.page_to, p.section_path, p.locator
      from public.document_passages p where p.version_id = v.id and not ('low_confidence' = any(p.flags));
    perform private.leie_enqueue('embed', d.connector_id, d.id, v.id);
  end if;
  update public.document_versions set publish_mode = case when v_access = 'link_only' then 'link_only' else 'text' end where id = v.id;
  return v_access;
end;
$$;

create or replace function private.leie_retire(p_version uuid, p_to text, p_reason text)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.knowledge_sources set publication_status = 'archived', updated_at = now() where document_version_id = p_version;
  update public.exam_papers set status = 'archived', updated_at = now() where source_version_id = p_version and status = 'published';
  update public.source_documents set published_version_id = null where published_version_id = p_version;
  perform private.leie_move(p_version, p_to, null, p_reason);
end;
$$;

-- What a reviewer must have seen before approving.
create or replace function private.leie_cautions(p_version uuid)
returns text[] language sql stable security definer set search_path = ''
as $$
  select array_remove(array[
    case when v.extraction_quality < 0.7 then 'The text may have been read badly (quality ' || round(v.extraction_quality * 100) || '%).' end,
    case when v.classified_by is null and coalesce(v.classification_confidence, 0) < 0.75 then 'The subject, grade or type is uncertain (confidence ' || round(coalesce(v.classification_confidence, 0) * 100) || '%). Check it and save the correct details.' end,
    case when cardinality(v.quality_flags) > 0 then 'Flagged while reading: ' || replace(array_to_string(v.quality_flags, ', '), '_', ' ') || '.' end,
    case when v.antivirus is null then 'The antivirus scan has not run yet. Only the file safety check has.' end,
    case when exists (select 1 from public.source_change_events e where e.version_id = v.id and e.status = 'open' and e.severity = 'critical') then 'Requirements changed since the previous version. Read the comparison first.' end,
    case when v.document_type = 'memorandum' and not exists (select 1 from public.exam_memos m where m.memo_version_id = v.id and m.status = 'confirmed') then 'No question paper has been confirmed for this memorandum.' end], null)
  from public.document_versions v where v.id = p_version
$$;

create or replace function public.leie_decide_version(p_version uuid, p_decision text, p_note text default null, p_acknowledged boolean default false, p_replace_previous boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v public.document_versions%rowtype; d public.source_documents%rowtype; s public.education_sources%rowtype; v_cautions text[]; v_access text; v_old uuid;
begin
  perform private.leie_can('sources:verify');
  select * into v from public.document_versions where id = p_version for update;
  if not found then raise exception 'Document version not found.' using errcode = 'P0002'; end if;
  select * into d from public.source_documents where id = v.document_id for update;
  select * into s from public.education_sources where id = d.source_id;
  v_cautions := private.leie_cautions(v.id);
  if p_decision in ('reject','withdraw','reopen') and coalesce(btrim(p_note), '') = '' then raise exception 'Give a reason.' using errcode = '22023'; end if;
  if p_decision = 'approve' then
    if v.state <> 'validation_pending' then raise exception 'Only a document that is waiting to be checked can be approved.' using errcode = 'P0001'; end if;
    if v.id <> d.latest_version_id then raise exception 'A newer version has been retrieved. Check that one instead.' using errcode = 'P0001'; end if;
    if cardinality(v_cautions) > 0 and not p_acknowledged then return jsonb_build_object('status', 'needs_acknowledgement', 'cautions', to_jsonb(v_cautions)); end if;
    if cardinality(v_cautions) > 0 and coalesce(btrim(p_note), '') = '' then raise exception 'Say what you checked before approving a document with cautions.' using errcode = '22023'; end if;
    update public.document_versions set approved_by = auth.uid(), approved_at = now() where id = v.id;
    perform private.leie_move(v.id, 'verified', null, 'Approved by a reviewer.');
    v_access := private.leie_set_publication(v.id);
    perform private.leie_move(v.id, 'indexed', null, case when v_access = 'link_only' then 'Listed with a link. The recorded terms do not permit using its text.' else 'Added to the search index.' end);
    if d.published_version_id is not null and d.published_version_id <> v.id then perform private.leie_retire(d.published_version_id, 'superseded', 'A newer version was approved.'); end if;
    if p_replace_previous and v.replaces_version_id is not null then
      select id into v_old from public.document_versions where id = v.replaces_version_id and state = 'published';
      if v_old is not null then perform private.leie_retire(v_old, 'superseded', 'Replaced by a later edition.'); end if;
    end if;
    update public.knowledge_sources set publication_status = 'published', updated_at = now() where document_version_id = v.id;
    perform private.leie_move(v.id, 'published');
    update public.document_versions set published_at = now() where id = v.id;
    update public.source_documents set published_version_id = v.id where id = d.id;
    update public.source_change_events set status = 'reviewed', reviewed_by = auth.uid(), reviewed_at = now(), review_note = left(p_note, 2000) where version_id = v.id and status = 'open' and event_type <> 'missing_from_source';
    if v.document_type = 'question_paper' and v.subject_code is not null and d.url ~ '^https://' then
      insert into public.exam_papers(title, subject, grade_band, exam_body, exam_year, exam_session, paper_number, rights_status, rights_note, source_url, status, reviewed_by, reviewed_at, source_version_id)
      select left(d.title, 200), cs.name, case when v.grade_min = v.grade_max then 'Grade ' || v.grade_min end, left(s.authority, 120), v.academic_year, replace(v.exam_session, '_', ' '), v.paper_number::text, 'link_only',
             left(s.attribution, 1000), d.url, 'published', auth.uid(), now(), v.id from public.curriculum_subjects cs where cs.code = v.subject_code
      on conflict do nothing;
    end if;
  elsif p_decision = 'reject' then
    if v.state not in ('validation_pending','processing_failed') then raise exception 'This document is not waiting for a decision.' using errcode = 'P0001'; end if;
    perform private.leie_move(v.id, 'rejected', null, p_note);
  elsif p_decision = 'withdraw' then
    if v.state <> 'published' then raise exception 'Only a published document can be withdrawn.' using errcode = 'P0001'; end if;
    perform private.leie_retire(v.id, 'rejected', p_note);
  elsif p_decision = 'reopen' then
    if v.state <> 'rejected' or v.failure_class = 'unsafe_file' or (v.antivirus->>'clean') = 'false' or not exists (select 1 from public.document_passages where version_id = v.id) then
      raise exception 'This document cannot be reopened.' using errcode = 'P0001'; end if;
    perform private.leie_move(v.id, 'validation_pending', null, p_note);
  else raise exception 'Unknown decision.' using errcode = '22023'; end if;
  insert into public.content_verifications(version_id, decision, decided_by, note, checks)
  values (v.id, p_decision, auth.uid(), nullif(btrim(p_note), ''), jsonb_build_object('cautions', to_jsonb(v_cautions), 'sha256', v.sha256, 'quality', v.extraction_quality, 'classification_confidence', v.classification_confidence, 'text_access', v_access,
     'terms', jsonb_build_object('internal_processing', s.internal_processing, 'ai_grounding', s.ai_grounding, 'learner_text', s.learner_text, 'needs_licence', s.needs_licence)));
  perform private.leie_audit('official_document.' || p_decision, 'document_version', v.id, jsonb_build_object('title', d.title, 'version', v.version_no, 'note', p_note, 'text_access', v_access));
  return jsonb_build_object('status', (select state from public.document_versions where id = v.id), 'text_access', v_access);
end;
$$;

create or replace function public.leie_correct_classification(p_version uuid, p_c jsonb, p_note text)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare v public.document_versions%rowtype;
begin
  perform private.leie_can('sources:verify');
  select * into v from public.document_versions where id = p_version for update;
  if not found then raise exception 'Document version not found.' using errcode = 'P0002'; end if;
  if v.state not in ('validation_pending') then raise exception 'Details can be corrected only while the document is waiting to be checked.' using errcode = 'P0001'; end if;
  update public.document_versions set document_type = coalesce(nullif(p_c->>'document_type', ''), 'other'), subject_code = nullif(p_c->>'subject_code', ''), grade_min = nullif(p_c->>'grade_min', '')::smallint, grade_max = nullif(p_c->>'grade_max', '')::smallint,
         academic_year = nullif(p_c->>'academic_year', '')::smallint, exam_session = nullif(p_c->>'exam_session', ''), paper_number = nullif(p_c->>'paper_number', '')::smallint, language_code = nullif(p_c->>'language_code', ''),
         curriculum_version = nullif(btrim(p_c->>'curriculum_version'), ''), classified_by = auth.uid(), updated_at = now() where id = v.id;
  -- a pairing made on the old details no longer stands
  delete from public.exam_memos where (paper_version_id = v.id or memo_version_id = v.id) and status = 'proposed';
  insert into public.content_verifications(version_id, decision, decided_by, note, checks)
  values (v.id, 'correct_classification', auth.uid(), nullif(btrim(p_note), ''), jsonb_build_object('before', jsonb_build_object('document_type', v.document_type, 'subject_code', v.subject_code, 'grade_min', v.grade_min, 'grade_max', v.grade_max,
     'academic_year', v.academic_year, 'exam_session', v.exam_session, 'paper_number', v.paper_number, 'language_code', v.language_code, 'curriculum_version', v.curriculum_version), 'after', p_c));
  perform private.leie_audit('official_document.corrected', 'document_version', v.id, p_c);
end;
$$;

create or replace function public.leie_decide_memo(p_paper uuid, p_memo uuid, p_confirm boolean)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare a public.document_versions%rowtype; b public.document_versions%rowtype;
begin
  perform private.leie_can('sources:verify');
  select * into a from public.document_versions where id = p_paper; select * into b from public.document_versions where id = p_memo;
  if a.document_type is distinct from 'question_paper' or b.document_type is distinct from 'memorandum' then raise exception 'Choose one question paper and one memorandum.' using errcode = '22023'; end if;
  if p_confirm and (a.subject_code, a.grade_min, a.grade_max, a.academic_year, a.exam_session, a.paper_number) is distinct from (b.subject_code, b.grade_min, b.grade_max, b.academic_year, b.exam_session, b.paper_number)
     or p_confirm and (a.subject_code is null or a.grade_min is null or a.academic_year is null or a.exam_session is null or a.paper_number is null) then
    raise exception 'The subject, grade, year, session and paper number must be known and the same on both.' using errcode = '22023';
  end if;
  insert into public.exam_memos(paper_version_id, memo_version_id, status, basis, decided_by, decided_at) values (a.id, b.id, case when p_confirm then 'confirmed' else 'rejected' end, '{"matched_on":["reviewer"]}', auth.uid(), now())
  on conflict (paper_version_id, memo_version_id) do update set status = excluded.status, decided_by = excluded.decided_by, decided_at = excluded.decided_at;
  perform private.leie_audit('official_document.memo_' || case when p_confirm then 'confirmed' else 'rejected' end, 'document_version', a.id, jsonb_build_object('memorandum', b.id));
end;
$$;

create or replace function public.leie_decide_mapping(p_mapping uuid, p_confirm boolean, p_competency uuid default null)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.leie_can('sources:verify');
  if p_competency is not null and not exists (select 1 from public.competencies c join public.competency_frameworks f on f.id = c.framework_id where c.id = p_competency and f.organisation_id is null) then raise exception 'Topic not found.' using errcode = 'P0002'; end if;
  update public.curriculum_mappings set status = case when p_confirm then 'confirmed' else 'rejected' end, competency_id = coalesce(p_competency, competency_id), decided_by = auth.uid(), decided_at = now() where id = p_mapping;
  if not found then raise exception 'Mapping not found.' using errcode = 'P0002'; end if;
  perform private.leie_audit('curriculum_mapping.' || case when p_confirm then 'confirmed' else 'rejected' end, 'curriculum_mapping', p_mapping, jsonb_build_object('competency', p_competency));
end;
$$;

-- Turns an approved curriculum document's confirmed headings into a draft framework for the existing curriculum review.
create or replace function public.leie_draft_framework(p_version uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v public.document_versions%rowtype; d public.source_documents%rowtype; v_items jsonb; v_subject text;
begin
  perform private.leie_can('sources:verify');
  select * into v from public.document_versions where id = p_version; select * into d from public.source_documents where id = v.document_id;
  if v.state is distinct from 'published' or v.document_type not in ('curriculum_statement','curriculum_policy','curriculum_amendment') then raise exception 'Approve a curriculum document first.' using errcode = 'P0001'; end if;
  select name into v_subject from public.curriculum_subjects where code = v.subject_code;
  select jsonb_agg(jsonb_build_object('code', 'T' || n, 'title', topic_label, 'sort_order', n, 'description', case when page is not null then 'Heading on page ' || page || ' of the source document.' end)) into v_items
    from (select topic_label, min(page) page, row_number() over (order by min(page), min(created_at), topic_label) n from public.curriculum_mappings where version_id = v.id and basis = 'document_heading' and status = 'confirmed' group by topic_label) x;
  if v_items is null then raise exception 'Confirm at least one topic heading first.' using errcode = 'P0001'; end if;
  return public.import_competency_framework(jsonb_build_object('code', 'official-' || left(replace(d.id::text, '-', ''), 12) || '-v' || v.version_no, 'name', d.title, 'subject', v_subject, 'country_code', 'ZA',
    'education_level', case when v.grade_min = v.grade_max then 'Grade ' || v.grade_min when v.grade_min is not null then 'Grades ' || v.grade_min || ' to ' || v.grade_max end, 'version_label', coalesce(v.curriculum_version, v.academic_year::text),
    'source', jsonb_build_object('title', d.title, 'url', d.url, 'retrieved_on', v.retrieved_at::date), 'competencies', v_items));
end;
$$;

-- ---------------------------------------------------------------------------
-- Registry controls
-- ---------------------------------------------------------------------------
create or replace function public.leie_save_terms(p_source uuid, p_terms jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare s public.education_sources%rowtype; r record; v_n integer := 0;
begin
  perform private.leie_can('sources:manage');
  if coalesce(btrim(p_terms->>'terms_note'), '') = '' then raise exception 'Say where the permission is stated and what it covers.' using errcode = '22023'; end if;
  update public.education_sources set automated_access = p_terms->>'automated_access', download = p_terms->>'download', internal_processing = p_terms->>'internal_processing', ai_grounding = p_terms->>'ai_grounding', learner_text = p_terms->>'learner_text',
         needs_licence = coalesce((p_terms->>'needs_licence')::boolean, false), terms_url = nullif(btrim(p_terms->>'terms_url'), ''), terms_note = left(p_terms->>'terms_note', 2000), terms_reviewed_by = auth.uid(), terms_reviewed_at = now(), updated_at = now()
   where id = p_source returning * into s;
  if not found then raise exception 'Source not found.' using errcode = 'P0002'; end if;
  for r in select d.published_version_id id from public.source_documents d where d.source_id = s.id and d.published_version_id is not null loop perform private.leie_set_publication(r.id); v_n := v_n + 1; end loop;
  perform private.leie_audit('official_source.terms_recorded', 'education_source', s.id, p_terms);
  return jsonb_build_object('documents_updated', v_n);
end;
$$;

create or replace function public.leie_save_connector(p_connector uuid, p_c jsonb)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.leie_can('sources:manage');
  update public.source_connectors set enabled = coalesce((p_c->>'enabled')::boolean, enabled), interval_minutes = coalesce((p_c->>'interval_minutes')::integer, interval_minutes), recheck_days = coalesce((p_c->>'recheck_days')::integer, recheck_days),
         next_check_at = case when (p_c->>'enabled')::boolean and not enabled then now() else least(next_check_at, now() + make_interval(mins => coalesce((p_c->>'interval_minutes')::integer, interval_minutes))) end, updated_at = now() where id = p_connector;
  if not found then raise exception 'Connector not found.' using errcode = 'P0002'; end if;
  perform private.leie_audit('source_connector.changed', 'source_connector', p_connector, p_c);
end;
$$;

create or replace function public.leie_sync_now(p_connector uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare c public.source_connectors%rowtype; v_id uuid;
begin
  perform private.leie_can('sources:manage');
  select * into c from public.source_connectors where id = p_connector;
  if not found then raise exception 'Connector not found.' using errcode = 'P0002'; end if;
  if c.kind = 'manual' then raise exception 'This source is filled by hand. There is nothing to check.' using errcode = '22023'; end if;
  if (select automated_access = 'refused' or not enabled from public.education_sources where id = c.source_id) then raise exception 'Automated access to this source is switched off.' using errcode = '42501'; end if;
  v_id := private.leie_enqueue('discover', c.id, null, null, now(), auth.uid());
  perform private.leie_audit('source_connector.sync_requested', 'source_connector', c.id);
  return jsonb_build_object('job_id', v_id);
end;
$$;

-- An authorised person adds one official address by hand: the route for a source that refuses automated checks.
create or replace function public.leie_add_document(p_connector uuid, p_url text, p_title text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare c public.source_connectors%rowtype; v_host text; v_doc uuid; v_ver uuid; v_job uuid;
begin
  perform private.leie_can('sources:manage');
  select * into c from public.source_connectors where id = p_connector;
  v_host := lower(substring(p_url from '^https?://([^/:?#@]+)(?:[/?#]|$)'));
  if v_host is null or not (v_host = any(c.allowed_hosts)) then raise exception 'The address must be on this institution''s own website (%).', array_to_string(c.allowed_hosts, ', ') using errcode = '22023'; end if;
  if (select download = 'refused' or automated_access = 'refused' from public.education_sources where id = c.source_id) then raise exception 'Downloading from this source is switched off.' using errcode = '42501'; end if;
  if exists (select 1 from public.source_documents where url = p_url) then raise exception 'That document is already registered.' using errcode = '23505'; end if;
  insert into public.source_documents(source_id, connector_id, url, title) values (c.source_id, c.id, p_url, left(btrim(p_title), 400)) returning id into v_doc;
  insert into public.document_versions(document_id, version_no) values (v_doc, 1) returning id into v_ver;
  update public.source_documents set latest_version_id = v_ver where id = v_doc;
  perform private.leie_log(null, v_ver, 'state', 'Added by an administrator.', '{}'::jsonb, 'info', null, 'discovered');
  perform private.leie_move(v_ver, 'retrieval_pending');
  v_job := private.leie_enqueue('retrieve', c.id, v_doc, v_ver, now(), auth.uid());
  perform private.leie_audit('official_document.added', 'source_document', v_doc, jsonb_build_object('url', p_url));
  return jsonb_build_object('document_id', v_doc, 'job_id', v_job);
end;
$$;

create or replace function public.leie_retry_job(p_job uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare j public.ingestion_jobs%rowtype; v_state text; v_id uuid;
begin
  perform private.leie_can('sources:manage');
  select * into j from public.ingestion_jobs where id = p_job for update;
  if not found then raise exception 'Job not found.' using errcode = 'P0002'; end if;
  if j.status = 'failed' then update public.ingestion_jobs set run_after = now(), requested_by = auth.uid() where id = j.id; v_id := j.id;
  elsif j.status = 'dead' then
    if j.version_id is not null then
      select state into v_state from public.document_versions where id = j.version_id;
      if v_state = 'processing_failed' and j.kind in ('retrieve','process','ocr') then
        perform private.leie_move(j.version_id, 'retry_pending', null, 'An administrator asked for another try.');
        update public.document_versions set resume_state = case when j.kind = 'retrieve' then 'retrieval_pending' when j.kind = 'ocr' then 'scanned' else coalesce(resume_state,
          case when not exists (select 1 from public.document_passages p where p.version_id = j.version_id) then case when safety_scan is null then 'quarantined' else 'scanned' end when classification_confidence is null then 'extracted' else 'classified' end) end where id = j.version_id;
        if j.kind = 'ocr' then perform private.leie_move(j.version_id, 'scanned'); end if;
      end if;
    end if;
    v_id := private.leie_enqueue(j.kind, j.connector_id, j.document_id, j.version_id, now(), auth.uid());
    if j.kind = 'ocr' then update public.ingestion_jobs set stats = j.stats where id = v_id; end if;
  else raise exception 'This job does not need another try.' using errcode = 'P0001'; end if;
  perform private.leie_audit('ingestion_job.retried', 'ingestion_job', j.id, jsonb_build_object('new_job', v_id));
  return jsonb_build_object('job_id', v_id);
end;
$$;

create or replace function public.leie_review_change(p_change uuid, p_dismiss boolean, p_note text)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.leie_can('sources:verify');
  if coalesce(btrim(p_note), '') = '' then raise exception 'Say what you decided.' using errcode = '22023'; end if;
  update public.source_change_events set status = case when p_dismiss then 'dismissed' else 'reviewed' end, reviewed_by = auth.uid(), reviewed_at = now(), review_note = left(p_note, 2000) where id = p_change and status = 'open';
  if not found then raise exception 'That change is not open.' using errcode = 'P0002'; end if;
  perform private.leie_audit('source_change.' || case when p_dismiss then 'dismissed' else 'reviewed' end, 'source_change_event', p_change, jsonb_build_object('note', p_note));
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading functions for the Source Intelligence Centre
-- ---------------------------------------------------------------------------
create or replace function public.leie_overview()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.leie_can('sources:view');
  return jsonb_build_object(
    'can_manage', private.has_platform_permission(auth.uid(), 'sources:manage'), 'can_verify', private.has_platform_permission(auth.uid(), 'sources:verify'),
    'workers', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'last_seen_at', last_seen_at, 'running', last_seen_at > now() - case when name like 'runner%' then interval '26 hours' else interval '30 minutes' end)), '[]'::jsonb) from public.ingestion_workers),
    'sources_registered', (select count(*) from public.education_sources),
    'sources_connected', (select count(distinct source_id) from public.source_connectors where enabled and health = 'connected' and last_success_at > now() - 2 * make_interval(mins => interval_minutes)),
    'connectors_failing', (select count(*) from public.source_connectors where enabled and health in ('blocked','unreachable','degraded')),
    'documents_published', (select count(*) from public.document_versions where state = 'published'),
    'awaiting_verification', (select count(*) from public.document_versions where state = 'validation_pending'),
    'new_publications_7d', (select count(*) from public.source_change_events where event_type = 'new_publication' and created_at > now() - interval '7 days'),
    'jobs_failed', (select count(*) from public.ingestion_jobs j where status = 'dead' and finished_at > now() - interval '30 days' and not exists (select 1 from public.ingestion_jobs k where k.kind = j.kind and k.created_at > j.created_at and ((k.kind = 'discover' and k.connector_id = j.connector_id) or k.document_id = j.document_id))),
    'jobs_waiting', (select count(*) from public.ingestion_jobs where status in ('queued','failed')), 'jobs_running', (select count(*) from public.ingestion_jobs where status = 'running'),
    'last_success_at', (select max(last_success_at) from public.source_connectors),
    'changes_open', (select count(*) from public.source_change_events where status = 'open' and event_type in ('revised','replacement')));
end;
$$;

create or replace function public.leie_sources()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.leie_can('sources:view');
  return (select coalesce(jsonb_agg(to_jsonb(s) - 'terms_reviewed_by' || jsonb_build_object('terms_reviewer', p.display_name,
      'documents', (select count(*) from public.source_documents d where d.source_id = s.id), 'published', (select count(*) from public.source_documents d where d.source_id = s.id and d.published_version_id is not null),
      'connectors', (select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('documents', (select count(*) from public.source_documents d where d.connector_id = c.id)) order by c.code), '[]'::jsonb) from public.source_connectors c where c.source_id = s.id)) order by s.created_at, s.code), '[]'::jsonb)
    from public.education_sources s left join public.profiles p on p.id = s.terms_reviewed_by);
end;
$$;

create or replace function public.leie_documents(p_filter jsonb default '{}'::jsonb, p_limit integer default 25, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_q text := nullif(btrim(p_filter->>'q'), ''); v_rows jsonb; v_total bigint;
begin
  perform private.leie_can('sources:view');
  with hit as (
    select d.id, d.title, d.url, d.source_id, d.missing_since, v.id version_id, v.version_no, v.state, v.document_type, v.subject_code, v.grade_min, v.grade_max, v.academic_year, v.exam_session, v.paper_number, v.language_code,
           v.extraction_quality, v.classification_confidence, v.classified_by is not null corrected, v.mapping_confidence, v.duplicate_of, v.quality_flags, v.failure_reason, v.updated_at, d.published_version_id
      from public.source_documents d join public.document_versions v on v.id = d.latest_version_id
     where (v_q is null or d.title ilike '%' || replace(replace(v_q, '\', '\\'), '%', '\%') || '%' or d.url = v_q)
       and (coalesce(p_filter->>'source', '') = '' or d.source_id = (p_filter->>'source')::uuid) and (coalesce(p_filter->>'state', '') = '' or v.state = p_filter->>'state')
       and (coalesce(p_filter->>'type', '') = '' or v.document_type = p_filter->>'type') and (coalesce(p_filter->>'subject', '') = '' or v.subject_code = p_filter->>'subject')
       and (coalesce(p_filter->>'year', '') = '' or v.academic_year = (p_filter->>'year')::integer) and (coalesce(p_filter->>'grade', '') = '' or (p_filter->>'grade')::integer between v.grade_min and v.grade_max)),
  page as (select * from hit order by updated_at desc, id limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0))
  select (select count(*) from hit), coalesce(jsonb_agg(to_jsonb(page) || jsonb_build_object('source', s.name) order by page.updated_at desc, page.id), '[]'::jsonb) into v_total, v_rows from page join public.education_sources s on s.id = page.source_id;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end;
$$;

create or replace function public.leie_document(p_document uuid, p_version uuid default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare d public.source_documents%rowtype; v_id uuid;
begin
  perform private.leie_can('sources:view');
  select * into d from public.source_documents where id = p_document;
  if not found then raise exception 'Document not found.' using errcode = 'P0002'; end if;
  v_id := coalesce((select id from public.document_versions where id = p_version and document_id = d.id), d.latest_version_id);
  return jsonb_build_object('document', to_jsonb(d), 'source', (select to_jsonb(s) from public.education_sources s where s.id = d.source_id),
    'version', (select to_jsonb(v) || jsonb_build_object('approved_by_name', (select display_name from public.profiles where id = v.approved_by)) from public.document_versions v where v.id = v_id), 'cautions', to_jsonb(private.leie_cautions(v_id)),
    'versions', (select jsonb_agg(jsonb_build_object('id', v.id, 'version_no', v.version_no, 'state', v.state, 'retrieved_at', v.retrieved_at, 'sha256', v.sha256, 'byte_size', v.byte_size) order by v.version_no desc) from public.document_versions v where v.document_id = d.id),
    'passage_count', (select count(*) from public.document_passages where version_id = v_id),
    'passages', (select coalesce(jsonb_agg(to_jsonb(p) - 'version_id' order by p.ordinal), '[]'::jsonb) from (select * from public.document_passages where version_id = v_id order by ordinal limit 20) p),
    'requirements', (select coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'statement', r.statement, 'page', r.page) order by r.ordinal), '[]'::jsonb) from (select * from public.curriculum_requirements where version_id = v_id order by ordinal limit 100) r),
    'mappings', (select coalesce(jsonb_agg(to_jsonb(m) || jsonb_build_object('competency', c.title) order by m.page, m.topic_label), '[]'::jsonb) from (select * from public.curriculum_mappings where version_id = v_id order by page limit 200) m left join public.competencies c on c.id = m.competency_id),
    'memos', (select coalesce(jsonb_agg(jsonb_build_object('paper_version_id', m.paper_version_id, 'memo_version_id', m.memo_version_id, 'status', m.status, 'paper', private.leie_citation(m.paper_version_id), 'memo', private.leie_citation(m.memo_version_id))), '[]'::jsonb) from public.exam_memos m where v_id in (m.paper_version_id, m.memo_version_id)),
    'changes', (select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at desc), '[]'::jsonb) from public.source_change_events e where e.document_id = d.id),
    'decisions', (select coalesce(jsonb_agg(jsonb_build_object('decision', c.decision, 'note', c.note, 'at', c.created_at, 'by', p.display_name, 'version_id', c.version_id) order by c.created_at desc), '[]'::jsonb) from public.content_verifications c left join public.profiles p on p.id = c.decided_by where c.version_id in (select id from public.document_versions where document_id = d.id)),
    'history', (select coalesce(jsonb_agg(to_jsonb(e) - 'trace_id' - 'connector_id' order by e.id), '[]'::jsonb) from (select * from public.ingestion_events where version_id = v_id order by id desc limit 100) e));
end;
$$;

create or replace function public.leie_passages(p_version uuid, p_offset integer default 0, p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.leie_can('sources:view');
  return (select coalesce(jsonb_agg(to_jsonb(p) - 'version_id' order by p.ordinal), '[]'::jsonb) from (select * from public.document_passages where version_id = p_version order by ordinal limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0)) p);
end;
$$;

create or replace function public.leie_compare(p_from uuid, p_to uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.leie_can('sources:view');
  return jsonb_build_object('from', private.leie_citation(p_from), 'to', private.leie_citation(p_to),
    'added', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select b.page_from page, b.section_path section, left(b.content, 1200) content from public.document_passages b where b.version_id = p_to and not exists (select 1 from public.document_passages a where a.version_id = p_from and a.content = b.content) order by b.ordinal limit 100) x),
    'removed', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select a.page_from page, a.section_path section, left(a.content, 1200) content from public.document_passages a where a.version_id = p_from and not exists (select 1 from public.document_passages b where b.version_id = p_to and b.content = a.content) order by a.ordinal limit 100) x),
    'details', (select e.details from public.source_change_events e where e.version_id = p_to and e.previous_version_id = p_from order by e.created_at desc limit 1));
end;
$$;

create or replace function public.leie_jobs(p_filter jsonb default '{}'::jsonb, p_limit integer default 25, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.leie_can('sources:view');
  return jsonb_build_object('total', (select count(*) from public.ingestion_jobs j where (coalesce(p_filter->>'status', '') = '' or j.status = p_filter->>'status') and (coalesce(p_filter->>'kind', '') = '' or j.kind = p_filter->>'kind')),
    'rows', (select coalesce(jsonb_agg(to_jsonb(j) - 'lease_token' - 'requested_by' || jsonb_build_object('connector', c.name, 'source', s.name, 'document', d.title, 'state', v.state, 'duration_ms', (extract(epoch from coalesce(j.finished_at, now()) - j.started_at) * 1000)::bigint) order by j.created_at desc), '[]'::jsonb)
      from (select * from public.ingestion_jobs j where (coalesce(p_filter->>'status', '') = '' or j.status = p_filter->>'status') and (coalesce(p_filter->>'kind', '') = '' or j.kind = p_filter->>'kind') order by j.created_at desc limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) j
      join public.source_connectors c on c.id = j.connector_id join public.education_sources s on s.id = c.source_id left join public.source_documents d on d.id = j.document_id left join public.document_versions v on v.id = j.version_id));
end;
$$;

create or replace function public.leie_job_history(p_job uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.leie_can('sources:view');
  return (select coalesce(jsonb_agg(to_jsonb(e) - 'connector_id' order by e.id), '[]'::jsonb) from (select * from public.ingestion_events where job_id = p_job order by id limit 200) e);
end;
$$;

create or replace function public.leie_changes(p_status text default 'open', p_limit integer default 25, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.leie_can('sources:view');
  return jsonb_build_object('total', (select count(*) from public.source_change_events where status = p_status and event_type <> 'new_publication'),
    'rows', (select coalesce(jsonb_agg(to_jsonb(e) || jsonb_build_object('source', s.name, 'title', d.title, 'reviewer', p.display_name) order by array_position(array['critical','important','notice','info'], e.severity), e.created_at desc), '[]'::jsonb)
      from (select * from public.source_change_events where status = p_status and event_type <> 'new_publication' order by array_position(array['critical','important','notice','info'], severity), created_at desc limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) e
      join public.education_sources s on s.id = e.source_id left join public.source_documents d on d.id = e.document_id left join public.profiles p on p.id = e.reviewed_by));
end;
$$;

-- Counted from what really happened. No prices: Learnora does not hold the providers' bills.
create or replace function public.leie_activity(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_since timestamptz := now() - make_interval(days => least(greatest(p_days, 1), 365));
begin
  perform private.leie_can('sources:view');
  return jsonb_build_object('since', v_since,
    'checks', (select count(*) from public.ingestion_jobs where kind = 'discover' and status = 'succeeded' and finished_at >= v_since),
    'retrievals', (select count(*) from public.ingestion_jobs where kind = 'retrieve' and status = 'succeeded' and finished_at >= v_since),
    'processed', (select count(*) from public.ingestion_events where event = 'state' and to_state = 'validation_pending' and from_state = 'curriculum_mapped' and at >= v_since),
    'failures', (select coalesce(jsonb_agg(jsonb_build_object('class', failure_class, 'count', n) order by n desc), '[]'::jsonb) from (select failure_class, count(*) n from public.ingestion_jobs where status = 'dead' and finished_at >= v_since group by 1) f),
    'bytes_stored', (select coalesce(sum(byte_size), 0) from (select distinct on (sha256) sha256, byte_size from public.document_versions where original_key is not null) x),
    'passages_indexed', (select count(*) from public.knowledge_chunks c join public.knowledge_sources s on s.id = c.source_id where s.document_version_id is not null and s.publication_status = 'published'),
    'passages_with_meaning_search', (select count(*) from public.knowledge_chunks c join public.knowledge_sources s on s.id = c.source_id where s.document_version_id is not null and s.publication_status = 'published' and c.embedding is not null),
    'embeddings_made', (select coalesce(sum((stats->>'embedded')::integer), 0) from public.ingestion_jobs where kind = 'embed' and created_at >= v_since),
    'ai_lookups', (select count(*) from public.knowledge_access_logs where at >= v_since), 'ai_lookups_with_sources', (select count(*) from public.knowledge_access_logs where at >= v_since and cardinality(version_ids) > 0),
    'decisions', (select coalesce(jsonb_agg(jsonb_build_object('action', a.action, 'at', a.created_at, 'by', p.display_name, 'details', a.metadata) order by a.created_at desc), '[]'::jsonb) from (select * from public.audit_events
        where (action like 'official\_%' or action like 'source\_%' or action like 'ingestion\_%' or action like 'curriculum\_mapping%') and created_at >= v_since order by created_at desc limit 50) a left join public.profiles p on p.id = a.actor_user_id));
end;
$$;

-- For the archive endpoint: where the stored original is, if this person may see it.
create or replace function public.leie_original(p_version uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v public.document_versions%rowtype;
begin
  perform private.leie_can('sources:view');
  select * into v from public.document_versions where id = p_version and original_key is not null;
  if not found then raise exception 'No stored file.' using errcode = 'P0002'; end if;
  if (v.safety_scan->>'safe') is distinct from 'true' or (v.antivirus->>'clean') = 'false' then raise exception 'This file did not pass the safety check and cannot be opened.' using errcode = '42501'; end if;
  perform private.leie_audit('official_document.original_opened', 'document_version', v.id);
  return jsonb_build_object('key', v.original_key, 'filename', v.original_filename, 'type', v.detected_type, 'sha256', v.sha256);
end;
$$;

-- ---------------------------------------------------------------------------
-- Retrieval
-- ---------------------------------------------------------------------------
-- Words and meaning together. Only published, approved, permitted text can be returned: the joins allow nothing else.
create or replace function public.search_official_knowledge(p_query text, p_embedding text default null, p_subject text default null, p_grade integer default null, p_curriculum_version text default null,
                                                             p_authority text default null, p_types text[] default null, p_limit integer default 6)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_words text[] := (select coalesce(array_agg(w), '{}') from (select w from unnest(tsvector_to_array(to_tsvector('english', left(p_query, 2000)))) w limit 40) x); v_query tsquery; v_vec extensions.vector(1024); v_need integer;
begin
  if cardinality(v_words) > 0 then select string_agg(quote_literal(w), ' | ')::tsquery into v_query from unnest(v_words) w; end if;
  if p_embedding is not null then v_vec := p_embedding::extensions.vector(1024); end if;
  v_need := least(2, cardinality(v_words));
  return (with allowed as (
      select s.id, v.id version_id from public.knowledge_sources s join public.document_versions v on v.id = s.document_version_id join public.source_documents d on d.id = v.document_id join public.education_sources e on e.id = d.source_id
       where s.publication_status = 'published' and v.state = 'published' and s.text_access in ('readers','ai_only')
         and (p_subject is null or v.subject_code is null or v.subject_code = p_subject) and (p_grade is null or v.grade_min is null or p_grade between v.grade_min and v.grade_max)
         and (p_curriculum_version is null or v.curriculum_version = p_curriculum_version) and (p_authority is null or e.code = p_authority) and (p_types is null or v.document_type = any(p_types))),
    words as (select c.id, row_number() over (order by ts_rank_cd(c.search_vector, v_query, 1) + case when c.search_vector @@ phraseto_tsquery('english', left(p_query, 300)) then 1 else 0 end desc, c.id) n
                from public.knowledge_chunks c join allowed a on a.id = c.source_id
               where v_query is not null and c.search_vector @@ v_query and (select count(*) from unnest(v_words) w where c.search_vector @@ quote_literal(w)::tsquery) >= v_need order by n limit 40),
    meaning as (select x.id, row_number() over (order by x.dist, x.id) n, 1 - x.dist similarity from (select c.id, c.embedding operator(extensions.<=>) v_vec dist from public.knowledge_chunks c join allowed a on a.id = c.source_id
               where v_vec is not null and c.embedding is not null order by 2 limit 40) x where x.dist <= 0.55),
    best as (select coalesce(w.id, m.id) id, coalesce(1.0 / (60 + w.n), 0) + coalesce(1.0 / (60 + m.n), 0) score, w.n is not null by_words, m.similarity from words w full join meaning m on m.id = w.id order by score desc, 1 limit least(greatest(p_limit, 1), 12))
    select coalesce(jsonb_agg(private.leie_citation(a.version_id) || jsonb_build_object('chunk_id', c.id, 'content', c.content, 'page_from', c.page_from, 'page_to', c.page_to, 'section', c.section_path, 'locator', c.locator, 'score', round(b.score::numeric, 5), 'by_words', b.by_words, 'similarity', round(b.similarity::numeric, 3),
        'topics', (select coalesce(jsonb_agg(distinct m.topic_label), '[]'::jsonb) from public.curriculum_mappings m where m.version_id = a.version_id and m.status = 'confirmed' and m.page between c.page_from and c.page_to)) order by b.score desc, c.id), '[]'::jsonb)
      from best b join public.knowledge_chunks c on c.id = b.id join allowed a on a.id = c.source_id);
end;
$$;

-- Approved documents, as titles and links, for anyone signed in.
create or replace function public.official_library(p_filter jsonb default '{}'::jsonb, p_limit integer default 20, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_q tsquery := case when coalesce(btrim(p_filter->>'q'), '') <> '' then plainto_tsquery('english', left(p_filter->>'q', 300)) end; v_out jsonb;
begin
  if auth.uid() is null and coalesce(auth.role(), '') <> 'service_role' then raise exception 'Sign in first.' using errcode = '42501'; end if;
  with hit as (select v.id, v.academic_year, d.title from public.source_documents d join public.document_versions v on v.id = d.published_version_id
     where v.state = 'published' and (v_q is null or to_tsvector('english', d.title) @@ v_q) and (coalesce(p_filter->>'type', '') = '' or v.document_type = p_filter->>'type') and (coalesce(p_filter->>'subject', '') = '' or v.subject_code = p_filter->>'subject')
       and (coalesce(p_filter->>'grade', '') = '' or (p_filter->>'grade')::integer between v.grade_min and v.grade_max) and (coalesce(p_filter->>'year', '') = '' or v.academic_year = (p_filter->>'year')::integer)),
  page as (select * from hit order by academic_year desc nulls last, title, id limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0))
  select jsonb_build_object('total', (select count(*) from hit), 'rows', coalesce(jsonb_agg(private.leie_citation(page.id) || jsonb_build_object('memorandum_url', (select md.url from public.exam_memos m join public.document_versions mv on mv.id = m.memo_version_id and mv.state = 'published' join public.source_documents md on md.id = mv.document_id
      where m.paper_version_id = page.id and m.status = 'confirmed')) order by page.academic_year desc nulls last, page.title, page.id), '[]'::jsonb)) into v_out from page;
  return v_out;
end;
$$;

create or replace function public.leie_log_access(p_user uuid, p_capability text, p_subject text, p_grade integer, p_versions uuid[], p_chunks uuid[], p_method text, p_ms integer)
returns void language sql volatile security definer set search_path = ''
as $$ insert into public.knowledge_access_logs(user_id, capability, subject_code, grade, version_ids, chunk_ids, method, latency_ms) values (p_user, left(p_capability, 60), p_subject, p_grade, coalesce(p_versions, '{}'), coalesce(p_chunks, '{}'), p_method, p_ms) $$;

-- Grants: everything closed, then opened one by one.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'leie\_%' or p.proname in ('search_official_knowledge','official_library') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' and f.proname in ('leie_decide_version','leie_correct_classification','leie_decide_memo','leie_decide_mapping','leie_draft_framework','leie_save_terms','leie_save_connector','leie_sync_now','leie_add_document','leie_retry_job','leie_review_change',
      'leie_overview','leie_sources','leie_documents','leie_document','leie_passages','leie_compare','leie_jobs','leie_job_history','leie_changes','leie_activity','leie_original','official_library') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    if f.nspname = 'public' then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- The six official sources and the school subjects
-- ---------------------------------------------------------------------------
-- Every connector starts switched off and "never checked". Terms start as "unknown", except where the institution's own
-- published terms already refuse something. No row says "permitted": only a person can record that.
insert into public.education_sources(code, name, authority, jurisdiction, role_note, homepage_url, attribution, needs_licence) values
 ('dbe','Department of Basic Education: curriculum','Department of Basic Education','South Africa','National curriculum and assessment policy for Grades R to 12.','https://www.education.gov.za/','Department of Basic Education, Republic of South Africa',false),
 ('nsc','Department of Basic Education: NSC examinations','Department of Basic Education','South Africa','National Senior Certificate papers, memoranda and examination guidelines.','https://www.education.gov.za/Curriculum/NationalSeniorCertificate%28NSC%29Examinations.aspx','Department of Basic Education, Republic of South Africa',false),
 ('umalusi','Umalusi','Umalusi','South Africa','Quality assurance and certification. Not a source of DBE curriculum requirements.','https://www.umalusi.org.za/','Umalusi, Council for Quality Assurance in General and Further Education and Training',false),
 ('saqa','South African Qualifications Authority','South African Qualifications Authority','South Africa','The national framework of qualifications. Not a source of school curriculum.','https://www.saqa.org.za/','South African Qualifications Authority',false),
 ('dbe-emis','Department of Basic Education: EMIS','Department of Basic Education','South Africa','Published education statistics only. Learner records and restricted school data are never collected.','https://www.education.gov.za/EMIS/tabid/57/Default.aspx','Department of Basic Education, Republic of South Africa',false),
 ('limpopo','Limpopo Department of Education','Limpopo Department of Education','Limpopo','Provincial circulars and support material. National policy still comes from the DBE.','http://www.edu.limpopo.gov.za/','Limpopo Department of Education',false);

-- Read on 1 January 2027. The reviewer fields stay empty, so the screen still asks a person to confirm.
update public.education_sources set download = 'refused', internal_processing = 'refused', ai_grounding = 'refused', learner_text = 'refused', needs_licence = true,
       terms_url = 'https://www.umalusi.org.za/wp-content/uploads/2025/06/Umalusi%20Terms%20and%20Conditions.pdf',
       terms_note = 'Section 6 of the website terms (effective 1 April 2024) prohibits "copying, reproducing, modifying, or distributing any content without prior written consent". Ask Umalusi for consent first.'
 where code = 'umalusi';
update public.education_sources set terms_url = 'https://www.education.gov.za/Terms.aspx',
       terms_note = 'The website terms say all contents are copyright, all rights reserved, and that rights not expressly granted are reserved. They do not mention automated access, copying for study or AI use. A person must decide, or ask the Department.'
 where code in ('dbe','nsc','dbe-emis');

insert into public.curriculum_subjects(code, name, aliases, grade_min, grade_max) values
 ('mathematics', 'Mathematics', array['maths','wiskunde']::text[], 0, 12),
 ('mathematical_literacy', 'Mathematical Literacy', array['maths literacy','maths lit','wiskundige geletterdheid']::text[], 10, 12),
 ('technical_mathematics', 'Technical Mathematics', array['tegniese wiskunde']::text[], 10, 12),
 ('physical_sciences', 'Physical Sciences', array['physical science','fisiese wetenskappe']::text[], 10, 12),
 ('technical_sciences', 'Technical Sciences', array['tegniese wetenskappe']::text[], 10, 12),
 ('life_sciences', 'Life Sciences', array['lewenswetenskappe']::text[], 10, 12),
 ('natural_sciences', 'Natural Sciences', array['natuurwetenskappe']::text[], 7, 9),
 ('natural_sciences_technology', 'Natural Sciences and Technology', array['natuurwetenskappe en tegnologie']::text[], 4, 6),
 ('agricultural_sciences', 'Agricultural Sciences', array['landbouwetenskappe']::text[], 10, 12),
 ('accounting', 'Accounting', array['rekeningkunde']::text[], 10, 12),
 ('business_studies', 'Business Studies', array['besigheidstudies']::text[], 10, 12),
 ('economics', 'Economics', array['ekonomie']::text[], 10, 12),
 ('economic_management_sciences', 'Economic and Management Sciences', array['ekonomiese en bestuurswetenskappe']::text[], 7, 9),
 ('geography', 'Geography', array['geografie']::text[], 10, 12),
 ('history', 'History', array['geskiedenis']::text[], 10, 12),
 ('social_sciences', 'Social Sciences', array['sosiale wetenskappe']::text[], 4, 9),
 ('technology', 'Technology', array['tegnologie']::text[], 7, 9),
 ('life_orientation', 'Life Orientation', array['lewensorientering','lewensoriëntering']::text[], 7, 12),
 ('life_skills', 'Life Skills', array['lewensvaardighede']::text[], 0, 6),
 ('creative_arts', 'Creative Arts', array['skeppende kunste']::text[], 7, 9),
 ('computer_applications_technology', 'Computer Applications Technology', array['rekenaartoepassingstegnologie']::text[], 10, 12),
 ('information_technology', 'Information Technology', array['inligtingstegnologie']::text[], 10, 12),
 ('engineering_graphics_design', 'Engineering Graphics and Design', array['ingenieursgrafika en -ontwerp','ingenieursgrafika en ontwerp']::text[], 10, 12),
 ('tourism', 'Tourism', array['toerisme']::text[], 10, 12),
 ('consumer_studies', 'Consumer Studies', array['verbruikerstudies']::text[], 10, 12),
 ('hospitality_studies', 'Hospitality Studies', array['gasvryheidstudies']::text[], 10, 12),
 ('english_home_language', 'English Home Language', array['english hl']::text[], 0, 12),
 ('english_first_additional', 'English First Additional Language', array['english fal']::text[], 0, 12),
 ('english_second_additional', 'English Second Additional Language', array['english sal']::text[], 0, 12),
 ('afrikaans_home_language', 'Afrikaans Home Language', array['afrikaans hl','afrikaans huistaal']::text[], 0, 12),
 ('afrikaans_first_additional', 'Afrikaans First Additional Language', array['afrikaans fal','afrikaans eerste addisionele taal']::text[], 0, 12);

insert into public.source_connectors(source_id, code, name, kind, entry_urls, allowed_hosts, config)
select s.id, c.code, c.name, c.kind, c.entry_urls, c.allowed_hosts, c.config from (values
 ('dbe', 'dbe-curriculum', 'Curriculum and assessment policy pages', 'html_index', array['https://www.education.gov.za/Curriculum/CurriculumAssessmentPolicyStatements(CAPS).aspx', 'https://www.education.gov.za/Curriculum/NationalCurriculumStatementsGradesR-12.aspx'], array['www.education.gov.za'], '{"follow":"/Curriculum/(NCSGradesR12|CurriculumAssessmentPolicyStatements)[^ ]*|CAPS for","max_depth":2,"max_pages":40}'::jsonb),
 ('dbe', 'dbe-learners', 'Learner information and support pages', 'html_index', array['https://www.education.gov.za/informationfor/learners.aspx'], array['www.education.gov.za'], '{"max_depth":0,"max_pages":5}'::jsonb),
 ('nsc', 'nsc-papers', 'Past papers and memoranda', 'html_index', array['https://www.education.gov.za/Curriculum/NationalSeniorCertificate%28NSC%29Examinations/NSCPastExaminationpapers.aspx'], array['www.education.gov.za'], '{"follow":"NSCPastExaminationpapers|(NSC|National Senior Certificate|November|June|March|Supplementary|Exemplar)[^/]*(20\\d\\d|papers)","max_depth":1,"max_pages":90}'::jsonb),
 ('nsc', 'nsc-information', 'Examination information and guidelines', 'html_index', array['https://www.education.gov.za/Curriculum/NationalSeniorCertificate%28NSC%29Examinations.aspx', 'https://www.education.gov.za/2021Grade12ExamGuidelines.aspx', 'https://www.education.gov.za/Curriculum/NationalSeniorCertificate(NSC)Examinations/2017NSCExamGuidelines.aspx'], array['www.education.gov.za'], '{"follow":"NationalSeniorCertificate[^ ]*(Guidelines|Reports)","max_depth":1,"max_pages":20}'::jsonb),
 ('umalusi', 'umalusi-publications', 'Publications', 'html_index', array['https://www.umalusi.org.za/'], array['www.umalusi.org.za'], '{"follow":"publications|reports|research|directives|policies","max_depth":1,"max_pages":20}'::jsonb),
 ('saqa', 'saqa-publications', 'Publications and policies', 'html_index', array['https://www.saqa.org.za/'], array['www.saqa.org.za'], '{"follow":"publications|policies|nqf|documents","max_depth":1,"max_pages":20}'::jsonb),
 ('dbe-emis', 'dbe-emis-statistics', 'Published statistics', 'html_index', array['https://www.education.gov.za/EMIS/tabid/57/Default.aspx'], array['www.education.gov.za'], '{"include":"statistic|realities|report","exclude":"learner (record|unit)|lurits|sa-?sams","follow":"Statistical Publications","max_depth":1,"max_pages":5}'::jsonb),
 ('limpopo', 'limpopo-publications', 'Circulars and support material', 'html_index', array['http://www.edu.limpopo.gov.za/'], array['www.edu.limpopo.gov.za', 'edu.limpopo.gov.za'], '{"follow":"circular|curriculum|documents|publications|downloads|exam","max_depth":1,"max_pages":20}'::jsonb)
) c(source, code, name, kind, entry_urls, allowed_hosts, config) join public.education_sources s on s.code = c.source;
