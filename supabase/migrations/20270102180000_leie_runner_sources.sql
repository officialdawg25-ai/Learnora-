-- The runner can read a source that Cloudflare's network cannot verify.
--
-- SAQA's web server leaves out the certificate that links its own to a trusted authority. The runner can be given
-- that public certificate, checked against its issuer, so the connection stays fully verified. Nothing is switched on here:
-- an administrator still records the terms and enables the source.
-- It replaces one function and adds one setting. No data is removed.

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
         -- A source that names the runner as its reader is read there, and every other source here.
         and (j.kind not in ('discover','retrieve') or (p_worker = 'runner') = (coalesce(c.config->>'reader', 'worker') = 'runner'))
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
revoke all on function public.leie_claim_jobs(text, text[], integer, jsonb, integer) from public, anon, authenticated;
grant execute on function public.leie_claim_jobs(text, text[], integer, jsonb, integer) to service_role;

update public.source_connectors set config = config || '{"reader":"runner"}'::jsonb, updated_at = now() where code = 'saqa-publications' and not config ? 'reader';
