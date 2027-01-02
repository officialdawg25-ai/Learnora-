-- Class work: what an educator sets for their own class (notes to read, links and questions), what comes back, and
-- what it shows. Also the class register and the record of topics taught. Adds only. Nothing here needs an academy, a
-- course or a publication review, because it is seen only by the class it was set for.
-- Undo: drop the functions, then class_work_submissions, class_work_keys, class_work_questions, class_work, class_topics.

create table public.class_work (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.institution_classes(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  competency_id uuid references public.competencies(id) on delete set null,
  follows_id uuid references public.class_work(id) on delete set null,
  title text not null check (length(btrim(title)) between 2 and 140),
  notes text not null default '' check (length(notes) <= 20000),
  links jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 6),
  show_answers text not null default 'handed_in' check (show_answers in ('handed_in','closed')),
  status text not null default 'draft' check (status in ('draft','set')),
  opens_at timestamptz, closes_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (status = 'draft' or (opens_at is not null and closes_at is not null and closes_at > opens_at))
);
create index class_work_class_idx on public.class_work(class_id, created_at desc);
create index class_work_by_idx on public.class_work(created_by);
create index class_work_competency_idx on public.class_work(competency_id) where competency_id is not null;
create index class_work_follows_idx on public.class_work(follows_id) where follows_id is not null;

create table public.class_work_questions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.class_work(id) on delete cascade,
  position smallint not null check (position between 1 and 30),
  kind text not null check (kind in ('choice','number','written')),
  prompt text not null check (length(btrim(prompt)) between 3 and 3000),
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  marks numeric(5,1) not null check (marks between 0.5 and 50),
  unique (work_id, position)
);
-- The answers are kept apart. No browser can read this table.
create table public.class_work_keys (
  question_id uuid primary key references public.class_work_questions(id) on delete cascade,
  answer text, tolerance numeric not null default 0 check (tolerance >= 0),
  explanation text not null default '' check (length(explanation) <= 3000),
  option_notes jsonb not null default '{}'::jsonb check (jsonb_typeof(option_notes) = 'object')
);
create table public.class_work_submissions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  work_id uuid not null references public.class_work(id) on delete cascade,
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  marks jsonb not null default '{}'::jsonb check (jsonb_typeof(marks) = 'object'),
  status text not null check (status in ('to_mark','marked')),
  awarded numeric(6,1), out_of numeric(6,1),
  feedback text check (feedback is null or length(feedback) <= 4000),
  marked_by uuid references public.profiles(id) on delete set null, marked_at timestamptz,
  handed_in_at timestamptz not null default now(),
  unique (work_id, learner_user_id)
);
create index class_work_submissions_learner_idx on public.class_work_submissions(learner_user_id, handed_in_at desc);
create index class_work_submissions_marked_by_idx on public.class_work_submissions(marked_by) where marked_by is not null;

create table public.class_topics (
  class_id uuid not null references public.institution_classes(id) on delete cascade,
  competency_id uuid not null references public.competencies(id) on delete cascade,
  planned_for date, taught_on date, note text not null default '' check (length(note) <= 500),
  updated_by uuid references public.profiles(id) on delete set null, updated_at timestamptz not null default now(),
  primary key (class_id, competency_id)
);
create index class_topics_competency_idx on public.class_topics(competency_id);
create index class_topics_by_idx on public.class_topics(updated_by);

-- Everything goes through the functions below, which decide who may see what and when.
alter table public.class_work enable row level security;
alter table public.class_work_questions enable row level security;
alter table public.class_work_keys enable row level security;
alter table public.class_work_submissions enable row level security;
alter table public.class_topics enable row level security;
revoke all on public.class_work, public.class_work_questions, public.class_work_keys, public.class_work_submissions, public.class_topics from anon, authenticated;
grant all on public.class_work, public.class_work_questions, public.class_work_keys, public.class_work_submissions, public.class_topics to service_role;
create policy class_work_staff on public.class_work for select to authenticated using (private.is_class_staff(class_id));
create policy class_topics_staff on public.class_topics for select to authenticated using (private.is_class_staff(class_id));
create policy class_work_submissions_own on public.class_work_submissions for select to authenticated using (learner_user_id = (select auth.uid()));
create policy class_work_questions_none on public.class_work_questions for select to authenticated using (false);
create policy class_work_keys_none on public.class_work_keys for select to authenticated using (false);

alter table public.user_notifications drop constraint if exists user_notifications_notification_type_check;
alter table public.user_notifications add constraint user_notifications_notification_type_check check (notification_type in (
  'guardian_request','guardian_invite_redeemed','guardian_learner_approved','guardian_learner_declined','guardian_connection_revoked','guardian_connection_activated','guardian_connection_rejected',
  'exam_marked','exam_dispute_resolved','content_moderated','family_message','attendance_update','financial_invoice','calendar_event','meeting_update','payment_confirmed','official_source','class_work','invitation'));

-- ---------------------------------------------------------------------------
-- Shared rules
-- ---------------------------------------------------------------------------
create or replace function private.class_work_for_staff(p_work uuid)
returns public.class_work language plpgsql stable security definer set search_path = ''
as $$
declare w public.class_work%rowtype;
begin
  select * into w from public.class_work where id = p_work;
  if not found or not private.is_class_staff(w.class_id) then raise exception 'Only the educators of this class can do this.' using errcode = '42501'; end if;
  return w;
end;
$$;

-- Null when a person has to mark it.
create or replace function private.class_work_auto(p_kind text, p_marks numeric, p_answer text, p_tolerance numeric, p_given text)
returns numeric language plpgsql immutable set search_path = ''
as $$
declare v text := replace(replace(btrim(coalesce(p_given, '')), ' ', ''), ',', '.');
begin
  if p_kind = 'written' then return case when btrim(coalesce(p_given, '')) = '' then 0 end; end if;
  if p_kind = 'choice' then return case when p_given = p_answer then p_marks else 0 end; end if;
  if length(v) > 40 or v !~ '^[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][-+]?[0-9]{1,2})?$' then return 0; end if;
  return case when abs(v::numeric - p_answer::numeric) <= p_tolerance then p_marks else 0 end;
end;
$$;

-- One piece of topic evidence for each finished, scored piece of work. Marking again corrects it.
create or replace function private.class_work_evidence(p_submission uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare s public.class_work_submissions%rowtype; v_competency uuid; v_ref text := 'class_work:' || p_submission; v_score numeric;
begin
  select * into s from public.class_work_submissions where id = p_submission;
  select competency_id into v_competency from public.class_work where id = s.work_id;
  if v_competency is null or s.status <> 'marked' or coalesce(s.out_of, 0) = 0 then return; end if;
  v_score := round(100 * s.awarded / s.out_of, 2);
  update public.learner_competency_evidence set score_value = v_score where learner_user_id = s.learner_user_id and competency_id = v_competency and evidence_reference = v_ref;
  if not found then
    insert into public.learner_competency_evidence(learner_user_id, competency_id, evidence_type, evidence_reference, score_value, score_scale, assisted)
    values (s.learner_user_id, v_competency, 'assessment', v_ref, v_score, 'percent', false);
  end if;
end;
$$;

create or replace function private.class_notify(p_class uuid, p_title text, p_body text, p_type text, p_resource uuid)
returns void language sql volatile security definer set search_path = ''
as $$
  select private.notify(m.user_id, 'learning', 'class_work', p_title, p_body, p_type, p_resource)
    from public.class_memberships m where m.class_id = p_class and m.role = 'learner' and m.status = 'active';
$$;

-- Practicals tell the class too. Before this, learners had to find them.
create or replace function private.on_practical_set()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform private.class_notify(new.class_id, 'Your teacher set a practical', 'Hand in by ' || to_char(new.closes_at at time zone 'Africa/Johannesburg', 'FMDD FMMonth, HH24:MI') || '. Open Science Labs to begin.', tg_table_name, new.id);
  return null;
end;
$$;
create trigger science_assignments_notify after insert on public.science_assignments for each row execute function private.on_practical_set();
create trigger chemlab_assignments_notify after insert on public.chemlab_practical_assignments for each row execute function private.on_practical_set();

-- ---------------------------------------------------------------------------
-- The educator
-- ---------------------------------------------------------------------------
create or replace function public.class_work_save(p_class uuid, p_work uuid, p jsonb)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare w public.class_work%rowtype; v_id uuid; q jsonb; v_q uuid; n int := 0; v_opts jsonb; v_key text; v_kind text; v_topic uuid := nullif(p->>'competency_id', '')::uuid; v_follows uuid := nullif(p->>'follows_id', '')::uuid; l jsonb;
begin
  if p_work is not null then
    w := private.class_work_for_staff(p_work);
    if w.class_id <> p_class then raise exception 'This work belongs to another class.' using errcode = '22023'; end if;
    perform 1 from public.class_work where id = p_work and status = 'draft' for update;
    if not found then raise exception 'This work has been set. Learners may have answered it, so it cannot be changed.' using errcode = '22023'; end if;
  elsif not private.is_class_staff(p_class) then raise exception 'Only the educators of this class can do this.' using errcode = '42501'; end if;
  if v_topic is not null and not exists (select 1 from public.competencies c join public.competency_frameworks f on f.id = c.framework_id join public.institution_classes k on k.id = p_class
      where c.id = v_topic and f.status = 'published' and (f.organisation_id is null or f.organisation_id = k.organisation_id)) then raise exception 'Choose a published topic.' using errcode = '22023'; end if;
  if v_follows is not null and not exists (select 1 from public.class_work where id = v_follows and class_id = p_class and id is distinct from p_work) then raise exception 'A follow-up must be for the same class.' using errcode = '22023'; end if;
  for l in select * from jsonb_array_elements(coalesce(p->'links', '[]'::jsonb)) loop
    if coalesce(l->>'url', '') !~ '^https://[^[:space:]<>"]+$' or length(l->>'url') not between 12 and 2000 or length(btrim(coalesce(l->>'title', ''))) not between 1 and 200 then raise exception 'Each link needs a title and an address that starts with https.' using errcode = '22023'; end if;
  end loop;
  if jsonb_array_length(coalesce(p->'questions', '[]'::jsonb)) > 30 then raise exception 'Use 30 questions or fewer.' using errcode = '22023'; end if;
  if p_work is null then
    insert into public.class_work(class_id, created_by, title) values (p_class, auth.uid(), btrim(p->>'title')) returning id into v_id;
  else v_id := p_work; delete from public.class_work_questions where work_id = v_id; end if;
  update public.class_work set title = btrim(p->>'title'), notes = coalesce(p->>'notes', ''), competency_id = v_topic, follows_id = v_follows, show_answers = coalesce(p->>'show_answers', 'handed_in'), updated_at = now(),
    links = coalesce((select jsonb_agg(jsonb_build_object('title', btrim(x->>'title'), 'url', x->>'url')) from jsonb_array_elements(coalesce(p->'links', '[]'::jsonb)) x), '[]'::jsonb) where id = v_id;
  for q in select * from jsonb_array_elements(coalesce(p->'questions', '[]'::jsonb)) loop
    n := n + 1; v_kind := q->>'kind'; v_key := nullif(btrim(coalesce(q->>'answer', '')), ''); v_opts := '[]'::jsonb;
    if v_kind = 'choice' then
      select coalesce(jsonb_agg(jsonb_build_object('id', chr(64 + i::int), 'text', btrim(o)) order by i), '[]'::jsonb) into v_opts from jsonb_array_elements_text(q->'options') with ordinality t(o, i);
      if jsonb_array_length(v_opts) not between 2 and 6 or exists (select 1 from jsonb_array_elements(v_opts) o where length(o->>'text') not between 1 and 500) then raise exception 'Question %: give 2 to 6 answers to choose from.', n using errcode = '22023'; end if;
      if not exists (select 1 from jsonb_array_elements(v_opts) o where o->>'id' = v_key) then raise exception 'Question %: mark which answer is correct.', n using errcode = '22023'; end if;
    elsif v_kind = 'number' then
      v_key := replace(v_key, ',', '.');
      if v_key is null or length(v_key) > 40 or v_key !~ '^[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][-+]?[0-9]{1,2})?$' then raise exception 'Question %: the correct answer must be a number.', n using errcode = '22023'; end if;
    end if;
    insert into public.class_work_questions(work_id, position, kind, prompt, options, marks) values (v_id, n, v_kind, btrim(q->>'prompt'), v_opts, (q->>'marks')::numeric) returning id into v_q;
    insert into public.class_work_keys(question_id, answer, tolerance, explanation, option_notes)
    values (v_q, case when v_kind <> 'written' then v_key end, coalesce(nullif(q->>'tolerance', '')::numeric, 0), coalesce(q->>'explanation', ''),
      case when v_kind = 'choice' then coalesce((select jsonb_object_agg(k, left(v, 500)) from jsonb_each_text(coalesce(q->'option_notes', '{}'::jsonb)) e(k, v) where btrim(v) <> '' and k <> v_key), '{}'::jsonb) else '{}'::jsonb end);
  end loop;
  return v_id;
end;
$$;

create or replace function public.class_work_set(p_work uuid, p_opens timestamptz, p_closes timestamptz)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare w public.class_work%rowtype := private.class_work_for_staff(p_work);
begin
  if p_closes is null or p_closes <= greatest(now(), coalesce(p_opens, now())) then raise exception 'The closing time must be later than the opening time, and not in the past.' using errcode = '22023'; end if;
  if btrim(w.notes) = '' and w.links = '[]'::jsonb and not exists (select 1 from public.class_work_questions where work_id = p_work) then raise exception 'Add notes, a link or a question first.' using errcode = '22023'; end if;
  update public.class_work set status = 'set', opens_at = coalesce(p_opens, now()), closes_at = p_closes, updated_at = now() where id = p_work and status = 'draft';
  if not found then raise exception 'This work has already been set.' using errcode = '22023'; end if;
  perform private.class_notify(w.class_id, 'New class work: ' || w.title, 'Hand in by ' || to_char(p_closes at time zone 'Africa/Johannesburg', 'FMDD FMMonth, HH24:MI') || '.', 'class_work', p_work);
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata) values (auth.uid(), 'class_work.set', 'class_work', p_work, jsonb_build_object('class_id', w.class_id));
end;
$$;

-- Closes now, or moves the closing time. Work already handed in is kept.
create or replace function public.class_work_close(p_work uuid, p_closes timestamptz default now())
returns timestamptz language plpgsql volatile security definer set search_path = ''
as $$
declare w public.class_work%rowtype := private.class_work_for_staff(p_work); v_at timestamptz;
begin
  if w.status <> 'set' then raise exception 'This work has not been set.' using errcode = '22023'; end if;
  v_at := greatest(coalesce(p_closes, now()), w.opens_at + interval '1 minute');
  update public.class_work set closes_at = v_at, updated_at = now() where id = p_work;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata) values (auth.uid(), 'class_work.closing', 'class_work', p_work, jsonb_build_object('closes_at', v_at));
  return v_at;
end;
$$;

create or replace function public.class_work_delete_draft(p_work uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.class_work_for_staff(p_work);
  delete from public.class_work where id = p_work and status = 'draft';
  if not found then raise exception 'Only a draft can be deleted.' using errcode = '22023'; end if;
end;
$$;

create or replace function public.class_work_list(p_class uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_class_staff(p_class) then raise exception 'Only the educators of this class can see its work.' using errcode = '42501'; end if;
  return jsonb_build_object('class_size', (select count(*) from public.class_memberships where class_id = p_class and role = 'learner' and status = 'active'),
    'work', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title, 'status', w.status, 'opens_at', w.opens_at, 'closes_at', w.closes_at, 'topic', c.title, 'follows_id', w.follows_id,
       'questions', (select count(*) from public.class_work_questions q where q.work_id = w.id), 'handed_in', s.n, 'to_mark', s.waiting, 'average', s.average) order by w.created_at desc)
      from (select * from public.class_work where class_id = p_class order by created_at desc limit 200) w left join public.competencies c on c.id = w.competency_id
      cross join lateral (select count(*) n, count(*) filter (where x.status = 'to_mark') waiting, round(avg(100 * x.awarded / nullif(x.out_of, 0)) filter (where x.status = 'marked')) average from public.class_work_submissions x where x.work_id = w.id) s), '[]'::jsonb));
end;
$$;

-- The whole piece of work with its answers, for its educators only.
create or replace function public.class_work_edit(p_work uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare w public.class_work%rowtype := private.class_work_for_staff(p_work);
begin
  return (to_jsonb(w) - 'created_by') || jsonb_build_object('questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'prompt', q.prompt, 'marks', q.marks, 'options', q.options,
      'answer', k.answer, 'tolerance', k.tolerance, 'explanation', k.explanation, 'option_notes', k.option_notes) order by q.position)
    from public.class_work_questions q join public.class_work_keys k on k.question_id = q.id where q.work_id = p_work), '[]'::jsonb));
end;
$$;

create or replace function public.class_work_results(p_work uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare w public.class_work%rowtype := private.class_work_for_staff(p_work);
begin
  return public.class_work_edit(p_work) || (with learners as (select m.user_id, coalesce(nullif(btrim(p.display_name), ''), 'Learner') name from public.class_memberships m left join public.profiles p on p.id = m.user_id
        where m.class_id = w.class_id and m.role = 'learner' and m.status = 'active'),
      subs as (select s.* from public.class_work_submissions s join learners l on l.user_id = s.learner_user_id where s.work_id = p_work)
    select jsonb_build_object(
      'learners', coalesce((select jsonb_agg(jsonb_build_object('learner_user_id', l.user_id, 'name', l.name, 'submission_id', s.id, 'status', coalesce(s.status, 'not_handed_in'), 'handed_in_at', s.handed_in_at, 'awarded', s.awarded, 'out_of', s.out_of,
          'answers', s.answers, 'marks', s.marks, 'feedback', s.feedback) order by (s.status is distinct from 'to_mark'), l.name) from learners l left join subs s on s.learner_user_id = l.user_id), '[]'::jsonb),
      -- for each question: how many got full marks, and how many chose each answer
      'items', coalesce((select jsonb_agg(jsonb_build_object('question_id', q.id, 'answered', (select count(*) from subs s where s.marks ? q.id::text),
          'full', (select count(*) from subs s where (s.marks->>(q.id::text))::numeric >= q.marks),
          'chosen', case when q.kind = 'choice' then (select coalesce(jsonb_object_agg(o->>'id', (select count(*) from subs s where s.answers->>(q.id::text) = o->>'id')), '{}'::jsonb) from jsonb_array_elements(q.options) o) end) order by q.position)
        from public.class_work_questions q where q.work_id = p_work), '[]'::jsonb),
      -- only learners who did both pieces are compared, so the two averages are of the same people
      'before', case when w.follows_id is not null then (select jsonb_build_object('title', (select title from public.class_work where id = w.follows_id), 'learners', count(*), 'first', round(avg(100 * a.awarded / a.out_of)), 'second', round(avg(100 * s.awarded / s.out_of)),
          'improved', count(*) filter (where s.awarded / s.out_of > a.awarded / a.out_of)) from subs s join public.class_work_submissions a on a.work_id = w.follows_id and a.learner_user_id = s.learner_user_id
          where s.status = 'marked' and a.status = 'marked' and s.out_of > 0 and a.out_of > 0) end));
end;
$$;

create or replace function public.class_work_mark(p_submission uuid, p_marks jsonb, p_feedback text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare s public.class_work_submissions%rowtype; w public.class_work%rowtype; q record; v_marks jsonb; v numeric; v_left int := 0; v_first boolean;
begin
  select * into s from public.class_work_submissions where id = p_submission for update;
  if not found then raise exception 'Only the educators of this class can do this.' using errcode = '42501'; end if;
  w := private.class_work_for_staff(s.work_id);
  if not exists (select 1 from public.class_memberships m where m.class_id = w.class_id and m.user_id = s.learner_user_id and m.role = 'learner' and m.status = 'active') then raise exception 'This learner is no longer in the class.' using errcode = '42501'; end if;
  v_marks := s.marks; v_first := s.marked_at is null;
  for q in select * from public.class_work_questions where work_id = s.work_id loop
    if coalesce(p_marks, '{}'::jsonb) ? q.id::text then
      v := (p_marks->>(q.id::text))::numeric;
      if v is null or v < 0 or v > q.marks then raise exception 'Question %: give a mark from 0 to %.', q.position, q.marks using errcode = '22023'; end if;
      v_marks := v_marks || jsonb_build_object(q.id::text, v);
    elsif not v_marks ? q.id::text then v_left := v_left + 1; end if;
  end loop;
  update public.class_work_submissions set marks = v_marks, feedback = nullif(btrim(coalesce(p_feedback, '')), ''), marked_by = auth.uid(), marked_at = now(), status = case when v_left = 0 then 'marked' else 'to_mark' end,
    awarded = case when v_left = 0 and out_of > 0 then (select sum(x.value::numeric) from jsonb_each_text(v_marks) x) end where id = p_submission returning * into s;
  if v_left = 0 then
    perform private.class_work_evidence(p_submission);
    if v_first then perform private.notify(s.learner_user_id, 'exam_results', 'class_work', 'Your class work was marked', w.title, 'class_work', w.id); end if;
  end if;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata) values (auth.uid(), 'class_work.marked', 'class_work_submission', p_submission, jsonb_build_object('awarded', s.awarded, 'out_of', s.out_of));
  return jsonb_build_object('status', s.status, 'awarded', s.awarded, 'out_of', s.out_of, 'left', v_left);
end;
$$;

-- ---------------------------------------------------------------------------
-- The learner
-- ---------------------------------------------------------------------------
create or replace function public.my_class_work()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'class_name', k.name, 'title', w.title, 'topic', c.title, 'opens_at', w.opens_at, 'closes_at', w.closes_at, 'questions', (select count(*) from public.class_work_questions q where q.work_id = w.id),
           'status', s.status, 'handed_in_at', s.handed_in_at, 'awarded', case when w.show_answers = 'handed_in' or w.closes_at <= now() then s.awarded end, 'out_of', s.out_of) order by (s.id is not null), w.closes_at), '[]'::jsonb)
    from public.class_work w join public.institution_classes k on k.id = w.class_id and k.status = 'active' left join public.competencies c on c.id = w.competency_id
    left join public.class_work_submissions s on s.work_id = w.id and s.learner_user_id = auth.uid()
   where w.status = 'set' and w.opens_at <= now() and w.closes_at > now() - interval '120 days' and private.is_class_member(w.class_id);
$$;

-- The work to do. Answers and explanations come only after handing in, and only when the educator chose to show them.
create or replace function public.my_class_work_open(p_work uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare w public.class_work%rowtype; s public.class_work_submissions%rowtype; v_show boolean;
begin
  select * into w from public.class_work where id = p_work and status = 'set' and opens_at <= now();
  if not found or not private.is_class_member(w.class_id) then raise exception 'This work is not open to you.' using errcode = '42501'; end if;
  select * into s from public.class_work_submissions where work_id = p_work and learner_user_id = auth.uid();
  v_show := s.id is not null and (w.show_answers = 'handed_in' or w.closes_at <= now());
  return jsonb_build_object('id', w.id, 'title', w.title, 'notes', w.notes, 'links', w.links, 'closes_at', w.closes_at, 'now', now(), 'show_answers', w.show_answers, 'answers_shown', v_show,
    'topic', (select jsonb_build_object('id', c.id, 'title', c.title) from public.competencies c where c.id = w.competency_id),
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'prompt', q.prompt, 'options', q.options, 'marks', q.marks) || case when v_show then
        jsonb_build_object('answer', k.answer, 'explanation', k.explanation, 'note', k.option_notes->>(s.answers->>(q.id::text)), 'awarded', s.marks->(q.id::text)) else '{}'::jsonb end order by q.position)
      from public.class_work_questions q join public.class_work_keys k on k.question_id = q.id where q.work_id = p_work), '[]'::jsonb),
    'mine', case when s.id is not null then jsonb_build_object('status', s.status, 'answers', s.answers, 'handed_in_at', s.handed_in_at, 'feedback', s.feedback, 'awarded', case when v_show then s.awarded end, 'out_of', s.out_of) end);
end;
$$;

-- Safe to send again: the same hand-in from the same device is recorded once.
create or replace function public.class_work_hand_in(p_work uuid, p_answers jsonb, p_client uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare w public.class_work%rowtype; q record; v_id uuid; v_marks jsonb := '{}'::jsonb; v_clean jsonb := '{}'::jsonb; v numeric; v_wait boolean := false; v_max numeric := 0; v_sum numeric := 0;
begin
  select * into w from public.class_work where id = p_work and status = 'set' and opens_at <= now();
  if not found or not private.is_class_member(w.class_id) then raise exception 'This work is not open to you.' using errcode = '42501'; end if;
  if exists (select 1 from public.class_work_submissions where work_id = p_work and learner_user_id = auth.uid()) then return public.my_class_work_open(p_work); end if;
  if w.closes_at <= now() then raise exception 'This work has closed. Ask your teacher for more time.' using errcode = '22023'; end if;
  if jsonb_typeof(p_answers) is distinct from 'object' then raise exception 'The answers could not be read.' using errcode = '22023'; end if;
  for q in select x.*, k.answer, k.tolerance from public.class_work_questions x join public.class_work_keys k on k.question_id = x.id where x.work_id = p_work loop
    v_max := v_max + q.marks; v_clean := v_clean || jsonb_build_object(q.id::text, left(coalesce(p_answers->>(q.id::text), ''), 8000));
    v := private.class_work_auto(q.kind, q.marks, q.answer, q.tolerance, v_clean->>(q.id::text));
    if v is null then v_wait := true; else v_marks := v_marks || jsonb_build_object(q.id::text, v); v_sum := v_sum + v; end if;
  end loop;
  insert into public.class_work_submissions(client_id, work_id, learner_user_id, answers, marks, status, awarded, out_of)
  values (p_client, p_work, auth.uid(), v_clean, v_marks, case when v_wait then 'to_mark' else 'marked' end, case when not v_wait and v_max > 0 then v_sum end, v_max)
  on conflict (work_id, learner_user_id) do nothing returning id into v_id;
  if v_id is not null then perform private.class_work_evidence(v_id); end if;
  return public.my_class_work_open(p_work);
end;
$$;

create or replace function public.class_work_guardian(p_learner uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.guardian_has_scope(p_learner, 'assessment_reports') then raise exception 'No consent to view this learner''s assessment reports.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x->>'closes_at' desc) from (select jsonb_build_object('title', w.title, 'topic', c.title, 'closes_at', w.closes_at, 'handed_in_at', s.handed_in_at, 'status', s.status, 'awarded', case when w.show_answers = 'handed_in' or w.closes_at <= now() then s.awarded end, 'out_of', s.out_of, 'feedback', s.feedback) x
      from public.class_work w join public.class_memberships m on m.class_id = w.class_id and m.user_id = p_learner and m.role = 'learner' and m.status = 'active' left join public.competencies c on c.id = w.competency_id
      left join public.class_work_submissions s on s.work_id = w.id and s.learner_user_id = p_learner where w.status = 'set' and w.opens_at <= now() order by w.closes_at desc limit 50) t), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- The register. It writes to the attendance record families already see.
-- ---------------------------------------------------------------------------
create or replace function public.class_register(p_class uuid, p_date date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_class_staff(p_class) then raise exception 'Only the educators of this class can take its register.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('learner_user_id', m.user_id, 'name', coalesce(nullif(btrim(p.display_name), ''), 'Learner'), 'status', r.attendance_status, 'note', r.explanation,
        'absent_30', (select count(*) from public.family_attendance_records a where a.learner_user_id = m.user_id and a.institution_id = k.organisation_id and a.attendance_status = 'absent' and a.attendance_date > p_date - 30 and a.attendance_date <= p_date)) order by p.display_name, m.user_id)
      from public.class_memberships m join public.institution_classes k on k.id = m.class_id left join public.profiles p on p.id = m.user_id
      left join public.family_attendance_records r on r.learner_user_id = m.user_id and r.attendance_date = p_date and r.institution_id = k.organisation_id
     where m.class_id = p_class and m.role = 'learner' and m.status = 'active'), '[]'::jsonb);
end;
$$;

create or replace function public.class_register_save(p_class uuid, p_date date, p_rows jsonb)
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare v_org uuid; r jsonb; n int := 0; v_hit int; v_today date := (now() at time zone 'Africa/Johannesburg')::date;
begin
  if not private.is_class_staff(p_class) then raise exception 'Only the educators of this class can take its register.' using errcode = '42501'; end if;
  if p_date > v_today or p_date < v_today - 14 then raise exception 'The register can be taken for today or the past 14 days.' using errcode = '22023'; end if;
  select organisation_id into v_org from public.institution_classes where id = p_class;
  for r in select * from jsonb_array_elements(p_rows) loop
    if not exists (select 1 from public.class_memberships m where m.class_id = p_class and m.user_id = (r->>'learner_user_id')::uuid and m.role = 'learner' and m.status = 'active') then raise exception 'A learner on this register is not in the class.' using errcode = '42501'; end if;
    insert into public.family_attendance_records as a (learner_user_id, institution_id, attendance_date, attendance_status, explanation, recorded_by)
    values ((r->>'learner_user_id')::uuid, v_org, p_date, r->>'status', nullif(left(btrim(coalesce(r->>'note', '')), 300), ''), auth.uid())
    on conflict (learner_user_id, attendance_date) do update set attendance_status = excluded.attendance_status, explanation = excluded.explanation, recorded_by = excluded.recorded_by
      where a.institution_id = v_org and (a.attendance_status, a.explanation) is distinct from (excluded.attendance_status, excluded.explanation);
    get diagnostics v_hit = row_count; n := n + v_hit;
  end loop;
  if n > 0 then insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata) values (auth.uid(), 'class.register.saved', 'institution_class', p_class, jsonb_build_object('date', p_date, 'changed', n)); end if;
  return n;
end;
$$;
-- A daily register would send families a message for every ordinary day. They are now told when a learner was not simply
-- present, and also when a record is corrected to that. Every record still shows on their attendance page.
create or replace trigger family_attendance_notification after insert or update of attendance_status on public.family_attendance_records
  for each row when (new.attendance_status <> 'present') execute function private.notify_family_activity();

-- ---------------------------------------------------------------------------
-- Topics planned and taught, beside what the class has shown
-- ---------------------------------------------------------------------------
create or replace function public.class_topic_plan(p_class uuid, p_framework uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_class_staff(p_class) then raise exception 'Only the educators of this class can see its plan.' using errcode = '42501'; end if;
  if not exists (select 1 from public.competency_frameworks f join public.institution_classes k on k.id = p_class where f.id = p_framework and f.status = 'published' and (f.organisation_id is null or f.organisation_id = k.organisation_id)) then
    raise exception 'This curriculum is not published.' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('competency_id', c.id, 'code', c.code, 'title', c.title, 'description', c.description, 'level', c.level, 'planned_for', t.planned_for, 'taught_on', t.taught_on, 'note', coalesce(t.note, ''),
        'evidence', s.n, 'secure', s.secure) order by c.sort_order, c.code)
      from public.competencies c left join public.class_topics t on t.class_id = p_class and t.competency_id = c.id
      cross join lateral (select count(*) n, count(*) filter (where x.mastery_state in ('demonstrated','mastered')) secure from public.learner_competency_mastery x
         join public.class_memberships m on m.user_id = x.learner_user_id and m.class_id = p_class and m.role = 'learner' and m.status = 'active' where x.competency_id = c.id) s
     where c.framework_id = p_framework), '[]'::jsonb);
end;
$$;

create or replace function public.class_topic_save(p_class uuid, p_competency uuid, p_planned date, p_taught date, p_note text default '')
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.is_class_staff(p_class) then raise exception 'Only the educators of this class can change its plan.' using errcode = '42501'; end if;
  if not exists (select 1 from public.competencies c join public.competency_frameworks f on f.id = c.framework_id join public.institution_classes k on k.id = p_class
      where c.id = p_competency and f.status = 'published' and (f.organisation_id is null or f.organisation_id = k.organisation_id)) then raise exception 'Choose a published topic.' using errcode = '22023'; end if;
  if p_taught > (now() at time zone 'Africa/Johannesburg')::date then raise exception 'The day it was taught cannot be in the future.' using errcode = '22023'; end if;
  insert into public.class_topics(class_id, competency_id, planned_for, taught_on, note, updated_by) values (p_class, p_competency, p_planned, p_taught, left(btrim(coalesce(p_note, '')), 500), auth.uid())
  on conflict (class_id, competency_id) do update set planned_for = excluded.planned_for, taught_on = excluded.taught_on, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

-- ---------------------------------------------------------------------------
-- Invitations: by email, and the person is told in the app
-- ---------------------------------------------------------------------------
create or replace function private.on_invited()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_where text;
begin
  if tg_table_name = 'class_memberships' then select c.name into v_where from public.institution_classes c where c.id = new.class_id;
  else select a.name into v_where from public.academies a where a.id = new.academy_id; end if;
  perform private.notify(new.user_id, 'learning', 'invitation', 'You are invited to ' || coalesce(v_where, 'a class'), 'Open Invitations to accept it.', tg_table_name, new.id);
  return null;
end;
$$;
create trigger class_memberships_invited after insert or update of status on public.class_memberships for each row when (new.status = 'invited') execute function private.on_invited();
create trigger academy_memberships_invited after insert or update of status on public.academy_memberships for each row when (new.status = 'invited') execute function private.on_invited();

-- Same limits as the class roster: an academy's administrators only, and not a way to test long lists of addresses.
create or replace function public.academy_invite(p_academy uuid, p_email text, p_role text)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare v_user uuid; v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if not private.can_admin_academy(p_academy) then raise exception 'Only the academy''s administrators can invite people.' using errcode = '42501'; end if;
  if p_role is null or p_role not in ('admin','editor','instructor','analyst') then raise exception 'Choose a role.' using errcode = '22023'; end if;
  if (select count(*) from public.audit_events where actor_user_id = auth.uid() and action = 'academy.invite' and created_at > now() - interval '1 day') >= 50 then raise exception 'You can invite up to 50 people a day.' using errcode = 'P0001'; end if;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata) values (auth.uid(), 'academy.invite', 'academy', p_academy, jsonb_build_object('role', p_role));
  select id into v_user from auth.users where lower(email) = v_email limit 1;
  if v_user is null then return 'not_found'; end if;
  if exists (select 1 from public.academy_memberships where academy_id = p_academy and user_id = v_user and status in ('invited','active')) then return 'already_member'; end if;
  insert into public.academy_memberships(academy_id, user_id, role, status, invited_by) values (p_academy, v_user, p_role, 'invited', auth.uid())
  on conflict (academy_id, user_id) do update set role = excluded.role, status = 'invited', invited_by = excluded.invited_by;
  return 'invited';
end;
$$;

create or replace function public.academy_team(p_academy uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.can_manage_academy(p_academy) then raise exception 'Only the academy team can see its members.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', coalesce(nullif(btrim(p.display_name), ''), 'Team member'), 'role', m.role, 'status', m.status) order by m.created_at)
    from public.academy_memberships m left join public.profiles p on p.id = m.user_id where m.academy_id = p_academy), '[]'::jsonb);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['private.class_work_for_staff(uuid)','private.class_work_auto(text,numeric,text,numeric,text)','private.class_work_evidence(uuid)','private.class_notify(uuid,text,text,text,uuid)','private.on_practical_set()','private.on_invited()'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['class_work_save(uuid,uuid,jsonb)','class_work_set(uuid,timestamptz,timestamptz)','class_work_close(uuid,timestamptz)','class_work_delete_draft(uuid)','class_work_list(uuid)','class_work_edit(uuid)','class_work_results(uuid)',
      'class_work_mark(uuid,jsonb,text)','my_class_work()','my_class_work_open(uuid)','class_work_hand_in(uuid,jsonb,uuid)','class_work_guardian(uuid)','class_register(uuid,date)','class_register_save(uuid,date,jsonb)','class_topic_plan(uuid,uuid)','class_topic_save(uuid,uuid,date,date,text)','academy_invite(uuid,text,text)','academy_team(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
