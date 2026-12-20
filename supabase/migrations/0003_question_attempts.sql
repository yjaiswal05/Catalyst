begin;

create table public.question_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete restrict,
  request_id uuid not null,
  selected_option_id uuid,
  selected_option_label text,
  selected_option_text text,
  submitted_answer text,
  is_correct boolean not null,
  submitted_at timestamptz not null default now(),
  explanation text,
  solution_steps jsonb,
  constraint question_attempts_request_key unique (student_id, request_id),
  constraint question_attempts_option_question_fkey
    foreign key (question_id, selected_option_id)
    references public.question_options (question_id, id) on delete restrict,
  constraint question_attempts_answer_check check (
    (selected_option_id is not null and selected_option_label is not null
      and selected_option_text is not null and submitted_answer is null)
    or
    (selected_option_id is null and selected_option_label is null
      and selected_option_text is null and submitted_answer is not null
      and length(submitted_answer) <= 128
      and submitted_answer ~ '^[+-]?([0-9]+([.][0-9]+)?|[.][0-9]+)$')
  ),
  constraint question_attempts_solution_steps_check check (
    solution_steps is null or jsonb_typeof(solution_steps) in ('object', 'array')
  )
);

create index question_attempts_student_question_time_idx
  on public.question_attempts (student_id, question_id, submitted_at desc, id desc);
create index question_attempts_question_option_idx
  on public.question_attempts (question_id, selected_option_id);

alter table public.question_attempts enable row level security;
revoke all on table public.question_attempts from public, anon, authenticated;
grant select on table public.question_attempts to authenticated;

create policy question_attempts_read_own on public.question_attempts
  for select to authenticated using (student_id = (select auth.uid()));

create function public.submit_question_attempt(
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
  v_option_label text;
  v_option_text text;
  v_correct_option_id uuid;
  v_correct_answer text;
  v_explanation text;
  v_solution_steps jsonb;
  v_is_correct boolean;
  v_attempt public.question_attempts%rowtype;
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

  -- Serialize retries before checking visibility, including concurrent first submissions.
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

  -- The question lock also serializes against the existing answer/option triggers.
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

  insert into public.question_attempts as a (
    student_id, question_id, request_id, selected_option_id,
    selected_option_label, selected_option_text, submitted_answer,
    is_correct, explanation, solution_steps
  ) values (
    v_student_id, p_question_id, p_request_id, p_selected_option_id,
    v_option_label, v_option_text, v_answer,
    v_is_correct, v_explanation, v_solution_steps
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

revoke all on function public.submit_question_attempt(uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_question_attempt(uuid, uuid, uuid, text)
  to authenticated;

commit;
