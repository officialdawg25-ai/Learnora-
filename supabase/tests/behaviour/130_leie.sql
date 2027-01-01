-- Official sources: closed to everyone by default, no step can be skipped, nothing unapproved can be found. CI-only data, rolled back.
-- The full journey, with files, is in services/leie/tests/pipeline.test.ts.
begin;
do $t$
declare r record; v_src uuid; v_con uuid; v_doc uuid; v_ver uuid; v_bad integer;
begin
  for r in select unnest(array['education_sources','source_connectors','source_pages','source_documents','document_versions','document_passages','curriculum_requirements','curriculum_mappings','exam_memos','ingestion_jobs','ingestion_events','content_verifications','source_change_events','knowledge_access_logs','ingestion_workers']) t loop
    assert (select relrowsecurity from pg_class where oid = ('public.' || r.t)::regclass), r.t || ' has row security';
    assert not has_table_privilege('anon', 'public.' || r.t, 'select,insert,update,delete') and not has_table_privilege('authenticated', 'public.' || r.t, 'select,insert,update,delete'), r.t || ' is closed to people';
    assert not has_table_privilege('service_role', 'public.' || r.t, 'insert,update,delete'), r.t || ' changes only through its functions';
  end loop;
  assert has_table_privilege('authenticated', 'public.curriculum_subjects', 'select') and not has_table_privilege('authenticated', 'public.curriculum_subjects', 'insert,update,delete'), 'the subject list can only be read';
  select count(*) into v_bad from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'leie\_%' or p.proname in ('official_library','search_official_knowledge')) and has_function_privilege('anon', p.oid, 'execute');
  assert v_bad = 0, 'nobody signed out can call these';
  assert (select count(*) from public.education_sources where 'permitted' in (automated_access, download, internal_processing, ai_grounding, learner_text) or terms_reviewed_at is not null) = 0, 'no permission is assumed';
  assert (select count(*) from public.source_connectors where enabled or health <> 'never_checked') = 0, 'no source claims to be connected';
  select id into v_src from public.education_sources where code = 'dbe'; if v_src is null then select id into v_src from public.education_sources order by code limit 1; end if;
  select id into v_con from public.source_connectors where source_id = v_src limit 1;
  insert into public.source_documents(source_id, connector_id, url, title) values (v_src, v_con, 'https://ci.invalid/a.pdf', 'CI only') returning id into v_doc;
  insert into public.document_versions(document_id, version_no) values (v_doc, 1) returning id into v_ver;
  begin perform private.leie_move(v_ver, 'published'); raise exception 'skipped'; exception when others then assert sqlerrm <> 'skipped', 'a step was skipped'; end;
  begin update public.document_versions set state = 'published' where id = v_ver; raise exception 'skipped'; exception when others then assert sqlerrm <> 'skipped', 'published without approval'; end;
  assert public.search_official_knowledge('CI only document') = '[]'::jsonb, 'an unapproved document is not found';
  raise notice 'official source checks passed';
end $t$;
rollback;
