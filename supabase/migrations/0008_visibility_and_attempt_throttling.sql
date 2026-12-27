begin;

create or replace function catalyst_private.is_question_available(p_question_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_section_id uuid;
  v_available boolean;
begin
  select q.section_id into v_section_id
  from public.questions as q
  join public.sections as s on s.id = q.section_id
  where q.id = p_question_id
    and q.status = 'PUBLISHED'
    and s.is_active;
  if not found then
    return false;
  end if;

  with recursive topic_chain(id, parent_id, section_id, is_active, path, cycle) as (
    select t.id, t.parent_id, t.section_id, t.is_active, array[t.id], false
    from public.questions as q
    join public.topics as t on t.id = q.topic_id and t.section_id = q.section_id
    where q.id = p_question_id
    union all
    select parent.id, parent.parent_id, parent.section_id, parent.is_active,
      child.path || parent.id, parent.id = any(child.path)
    from public.topics as parent
    join topic_chain as child on child.parent_id = parent.id
    where not child.cycle
  )
  select pg_catalog.count(*) > 0
    and pg_catalog.bool_and(
      c.section_id = v_section_id and c.is_active and not c.cycle
    )
  into v_available
  from topic_chain as c;

  return coalesce(v_available, false);
end;
$$;

alter function catalyst_private.is_question_available(uuid) owner to postgres;
revoke all on function catalyst_private.is_question_available(uuid)
  from public, anon, authenticated, service_role;
grant execute on function catalyst_private.is_question_available(uuid)
  to authenticated;

drop policy questions_read_published on public.questions;
create policy questions_read_published on public.questions
  for select to authenticated
  using (catalyst_private.is_question_available(id));

drop policy question_options_read_published on public.question_options;
create policy question_options_read_published on public.question_options
  for select to authenticated
  using (catalyst_private.is_question_available(question_id));

drop policy question_sets_read_published on public.question_sets;
create policy question_sets_read_published on public.question_sets
  for select to authenticated
  using (exists (
    select 1
    from public.questions as q
    where q.question_set_id = question_sets.id
      and catalyst_private.is_question_available(q.id)
  ));

create table catalyst_private.question_attempt_rate_limit_config (
  id text primary key check (id in ('hourly', 'daily')),
  max_attempts integer not null check (
    (id = 'hourly' and max_attempts between 1 and 120)
    or (id = 'daily' and max_attempts between 1 and 1000)
  ),
  window_seconds integer not null check (
    (id = 'hourly' and window_seconds = 3600)
    or (id = 'daily' and window_seconds = 86400)
  )
);

alter table catalyst_private.question_attempt_rate_limit_config owner to postgres;
revoke all on table catalyst_private.question_attempt_rate_limit_config
  from public, anon, authenticated, service_role;

insert into catalyst_private.question_attempt_rate_limit_config
  (id, max_attempts, window_seconds)
values
  ('hourly', 120, 3600),
  ('daily', 1000, 86400);

create or replace function public.submit_question_attempt(
  p_question_id uuid,
  p_request_id uuid,
  p_selected_option_id uuid default null,
  p_submitted_answer text default null
)
returns table (
  attempt_id uuid,
  question_id uuid,
  is_correct boolean,
  submitted_at timestamptz,
  selected_option_label text,
  selected_option_text text,
  submitted_answer text,
  explanation text,
  solution_steps jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := auth.uid();
  v_type text;
  v_answer text;
  v_parent_id uuid;
  v_ancestor_active boolean;
  v_visited_topics uuid[] := array[]::uuid[];
  v_option_label text;
  v_option_text text;
  v_correct_option_id uuid;
  v_correct_answer text;
  v_explanation text;
  v_solution_steps jsonb;
  v_is_correct boolean;
  v_attempt public.question_attempts%rowtype;
  v_config_count bigint;
  v_hourly_max_attempts integer;
  v_hourly_window_seconds integer;
  v_daily_max_attempts integer;
  v_daily_window_seconds integer;
  v_hourly_attempts bigint;
  v_daily_attempts bigint;
  v_now timestamptz;
  v_submitted_at timestamptz;
begin
  if v_student_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_question_id is null or p_request_id is null then
    raise exception 'Invalid submission' using errcode = '22023';
  end if;

  if p_selected_option_id is not null then
    if p_submitted_answer is not null then
      raise exception 'Invalid submission' using errcode = '22023';
    end if;
  else
    if p_submitted_answer is null or pg_catalog.length(p_submitted_answer) > 128 then
      raise exception 'Invalid submission' using errcode = '22023';
    end if;
    v_answer := pg_catalog.regexp_replace(p_submitted_answer, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    if v_answer !~ '^[+-]?([0-9]+([.][0-9]+)?|[.][0-9]+)$' then
      raise exception 'Invalid submission' using errcode = '22023';
    end if;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_student_id::text || ':' || p_request_id::text, 0)
  );
  select a.* into v_attempt from public.question_attempts as a
  where a.student_id = v_student_id and a.request_id = p_request_id;
  if found then
    if v_attempt.question_id is distinct from p_question_id
      or v_attempt.selected_option_id is distinct from p_selected_option_id
      or v_attempt.submitted_answer is distinct from v_answer then
      raise exception 'Invalid submission' using errcode = '22023';
    end if;
    return query select v_attempt.id, v_attempt.question_id, v_attempt.is_correct,
      v_attempt.submitted_at, v_attempt.selected_option_label, v_attempt.selected_option_text,
      v_attempt.submitted_answer, v_attempt.explanation, v_attempt.solution_steps;
    return;
  end if;

  select q.question_type, t.parent_id into v_type, v_parent_id
  from public.questions as q
  join public.topics as t on t.id = q.topic_id and t.section_id = q.section_id
  join public.sections as s on s.id = q.section_id
  where q.id = p_question_id and q.status = 'PUBLISHED'
    and t.is_active and s.is_active
  for share of q, t, s;
  if not found then
    raise exception 'Question unavailable' using errcode = 'P0002';
  end if;

  while v_parent_id is not null loop
    if v_parent_id = any(v_visited_topics) then
      raise exception 'Question unavailable' using errcode = 'P0002';
    end if;
    v_visited_topics := pg_catalog.array_append(v_visited_topics, v_parent_id);
    select t.parent_id, t.is_active into v_parent_id, v_ancestor_active
    from public.topics as t where t.id = v_parent_id for share;
    if not found or not v_ancestor_active then
      raise exception 'Question unavailable' using errcode = 'P0002';
    end if;
  end loop;

  if v_type = 'MCQ' then
    if p_selected_option_id is null then
      raise exception 'Invalid submission' using errcode = '22023';
    end if;
    select o.option_label, o.option_text into v_option_label, v_option_text
    from public.question_options as o
    where o.question_id = p_question_id and o.id = p_selected_option_id;
    if not found then
      raise exception 'Invalid submission' using errcode = '22023';
    end if;
  else
    if p_selected_option_id is not null then
      raise exception 'Invalid submission' using errcode = '22023';
    end if;
  end if;

  select a.correct_option_id, a.correct_answer, a.explanation, a.solution_steps
    into v_correct_option_id, v_correct_answer, v_explanation, v_solution_steps
  from public.question_answers as a where a.question_id = p_question_id;
  if not found then
    raise exception 'Question unavailable' using errcode = 'P0002';
  end if;

  if v_type = 'MCQ' then
    if v_correct_option_id is null or v_correct_answer is not null then
      raise exception 'Question unavailable' using errcode = 'P0002';
    end if;
    v_is_correct := p_selected_option_id = v_correct_option_id;
  else
    if v_correct_option_id is not null or v_correct_answer is null
      or v_correct_answer !~ '^[+-]?([0-9]+([.][0-9]+)?|[.][0-9]+)$' then
      raise exception 'Question unavailable' using errcode = 'P0002';
    end if;
    begin
      v_is_correct := v_answer::numeric = v_correct_answer::numeric;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Question unavailable' using errcode = 'P0002';
    end;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('catalyst.attempt-rate:' || v_student_id::text, 0)
  );
  select pg_catalog.count(*),
    pg_catalog.max(c.max_attempts) filter (where c.id = 'hourly'),
    pg_catalog.max(c.window_seconds) filter (where c.id = 'hourly'),
    pg_catalog.max(c.max_attempts) filter (where c.id = 'daily'),
    pg_catalog.max(c.window_seconds) filter (where c.id = 'daily')
  into v_config_count, v_hourly_max_attempts, v_hourly_window_seconds,
    v_daily_max_attempts, v_daily_window_seconds
  from catalyst_private.question_attempt_rate_limit_config as c;
  if v_config_count <> 2
    or v_hourly_max_attempts is null or v_hourly_window_seconds is null
    or v_daily_max_attempts is null or v_daily_window_seconds is null then
    raise exception 'Attempt submission is temporarily unavailable' using errcode = '55000';
  end if;

  v_now := pg_catalog.clock_timestamp();
  v_submitted_at := v_now;
  select
    pg_catalog.count(*) filter (
      where a.submitted_at >= v_now - pg_catalog.make_interval(secs => v_hourly_window_seconds)
    ),
    pg_catalog.count(*)
  into v_hourly_attempts, v_daily_attempts
  from public.question_attempts as a
  where a.student_id = v_student_id
    and a.submitted_at >= v_now - pg_catalog.make_interval(secs => v_daily_window_seconds);
  if v_hourly_attempts >= v_hourly_max_attempts
    or v_daily_attempts >= v_daily_max_attempts then
    raise exception 'Practice attempt rate limit reached' using errcode = 'P0001';
  end if;

  insert into public.question_attempts as a (
    student_id, question_id, request_id, selected_option_id,
    selected_option_label, selected_option_text, submitted_answer,
    is_correct, submitted_at, explanation, solution_steps
  ) values (
    v_student_id, p_question_id, p_request_id, p_selected_option_id,
    v_option_label, v_option_text, v_answer,
    v_is_correct, v_submitted_at, v_explanation, v_solution_steps
  )
  on conflict on constraint question_attempts_request_key do nothing
  returning a.* into v_attempt;

  if not found then
    select a.* into v_attempt from public.question_attempts as a
    where a.student_id = v_student_id and a.request_id = p_request_id;
    if v_attempt.question_id is distinct from p_question_id
      or v_attempt.selected_option_id is distinct from p_selected_option_id
      or v_attempt.submitted_answer is distinct from v_answer then
      raise exception 'Invalid submission' using errcode = '22023';
    end if;
  end if;

  return query select v_attempt.id, v_attempt.question_id, v_attempt.is_correct,
    v_attempt.submitted_at, v_attempt.selected_option_label, v_attempt.selected_option_text,
    v_attempt.submitted_answer, v_attempt.explanation, v_attempt.solution_steps;
end;
$$;

alter function public.submit_question_attempt(uuid, uuid, uuid, text) owner to postgres;
revoke all on function public.submit_question_attempt(uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_question_attempt(uuid, uuid, uuid, text)
  to authenticated;

commit;
