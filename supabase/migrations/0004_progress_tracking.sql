begin;

create table public.question_bookmarks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint question_bookmarks_student_question_key unique (student_id, question_id)
);

create index question_bookmarks_student_time_idx
  on public.question_bookmarks (student_id, created_at desc, id desc);
create index question_bookmarks_question_idx on public.question_bookmarks (question_id);
create index question_attempts_student_time_idx
  on public.question_attempts (student_id, submitted_at desc, id desc);

create function catalyst_private.is_question_available(p_question_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive ancestors as (
    select t.id, t.parent_id, t.is_active
    from public.questions as q
    join public.sections as s on s.id = q.section_id
    join public.topics as t on t.id = q.topic_id
    where q.id = p_question_id and q.status = 'PUBLISHED' and s.is_active
    union all
    select parent.id, parent.parent_id, parent.is_active
    from public.topics as parent
    join ancestors as child on child.parent_id = parent.id
  )
  select exists (select 1 from ancestors)
    and not exists (select 1 from ancestors where not is_active);
$$;
revoke all on function catalyst_private.is_question_available(uuid) from public, anon, authenticated, service_role;
grant execute on function catalyst_private.is_question_available(uuid) to authenticated;

alter table public.question_bookmarks enable row level security;
revoke all on public.question_bookmarks from public, anon, authenticated;
grant select, delete on public.question_bookmarks to authenticated;
grant insert (student_id, question_id) on public.question_bookmarks to authenticated;

create policy question_bookmarks_read_own on public.question_bookmarks
  for select to authenticated using (student_id = (select auth.uid()));
create policy question_bookmarks_insert_own on public.question_bookmarks
  for insert to authenticated with check (
    student_id = (select auth.uid())
    and catalyst_private.is_question_available(question_id)
  );
create policy question_bookmarks_delete_own on public.question_bookmarks
  for delete to authenticated using (student_id = (select auth.uid()));

create function public.get_my_progress()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_result jsonb;
begin
  if v_student is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  with my_attempts as materialized (
    select a.question_id, a.is_correct, q.section_id, q.topic_id
    from public.question_attempts as a
    join public.questions as q on q.id = a.question_id
    where a.student_id = v_student
  ),
  section_counts as (
    select s.id, s.name, s.slug, s.display_order,
      pg_catalog.count(a.question_id) as attempts,
      pg_catalog.count(a.question_id) filter (where a.is_correct) as correct,
      pg_catalog.count(distinct a.question_id) as unique_questions
    from public.sections as s
    left join my_attempts as a on a.section_id = s.id
    where s.slug in ('varc', 'dilr', 'qa')
    group by s.id, s.name, s.slug, s.display_order
  ),
  topic_counts as (
    select t.id, t.name, t.parent_id, parent.name as parent_name, s.name as section,
      pg_catalog.count(*) as attempts, pg_catalog.count(*) filter (where a.is_correct) as correct,
      pg_catalog.count(distinct a.question_id) as unique_questions
    from my_attempts as a
    join public.topics as t on t.id = a.topic_id
    left join public.topics as parent on parent.id = t.parent_id
    join public.sections as s on s.id = a.section_id
    group by t.id, t.name, t.parent_id, parent.name, s.name
  )
  select pg_catalog.jsonb_build_object(
    'total_attempts', (select pg_catalog.count(*) from my_attempts),
    'correct_attempts', (select pg_catalog.count(*) from my_attempts where is_correct),
    'unique_questions', (select pg_catalog.count(distinct question_id) from my_attempts),
    'sections_practiced', (select pg_catalog.count(distinct section_id) from my_attempts),
    'sections', coalesce((select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('id', id, 'name', name, 'slug', slug,
        'attempts', attempts, 'correct', correct, 'unique_questions', unique_questions)
      order by display_order, id) from section_counts), '[]'::jsonb),
    'topics', coalesce((select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('id', id, 'name', name, 'parent_id', parent_id, 'parent_name', parent_name,
        'section', section, 'attempts', attempts, 'correct', correct,
        'unique_questions', unique_questions)
      order by attempts desc, name, id) from topic_counts), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

create function public.get_my_practice_history(
  p_section_id uuid default null,
  p_topic_id uuid default null,
  p_correct boolean default null,
  p_before_time timestamptz default null,
  p_before_id uuid default null
)
returns table (
  attempt_id uuid, question_id uuid, question_title text, question_visible boolean,
  section_id uuid, section_name text, topic_id uuid, topic_name text,
  parent_topic_name text, submitted_at timestamptz, is_correct boolean,
  selected_option_label text, selected_option_text text, submitted_answer text,
  explanation text, solution_steps jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
begin
  if v_student is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if (p_before_time is null) <> (p_before_id is null) then
    raise exception 'Invalid cursor' using errcode = '22023';
  end if;
  return query
    select a.id, q.id,
      case when catalyst_private.is_question_available(q.id) then q.title else null end,
      catalyst_private.is_question_available(q.id),
      s.id, s.name, t.id, t.name, parent.name, a.submitted_at, a.is_correct,
      a.selected_option_label, a.selected_option_text, a.submitted_answer,
      a.explanation, a.solution_steps
    from public.question_attempts as a
    join public.questions as q on q.id = a.question_id
    join public.sections as s on s.id = q.section_id
    join public.topics as t on t.id = q.topic_id
    left join public.topics as parent on parent.id = t.parent_id
    where a.student_id = v_student
      and (p_section_id is null or q.section_id = p_section_id)
      and (p_topic_id is null or q.topic_id = p_topic_id)
      and (p_correct is null or a.is_correct = p_correct)
      and (p_before_time is null or (a.submitted_at, a.id) < (p_before_time, p_before_id))
    order by a.submitted_at desc, a.id desc
    limit 21;
end;
$$;

create function public.get_my_bookmarks(
  p_before_time timestamptz default null,
  p_before_id uuid default null
)
returns table (
  bookmark_id uuid, question_id uuid, question_title text, question_visible boolean,
  section_name text, topic_name text, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
begin
  if v_student is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if (p_before_time is null) <> (p_before_id is null) then
    raise exception 'Invalid cursor' using errcode = '22023';
  end if;
  return query
    select b.id, q.id,
      case when catalyst_private.is_question_available(q.id) then q.title else null end,
      catalyst_private.is_question_available(q.id), s.name, t.name, b.created_at
    from public.question_bookmarks as b
    join public.questions as q on q.id = b.question_id
    join public.sections as s on s.id = q.section_id
    join public.topics as t on t.id = q.topic_id
    where b.student_id = v_student
      and (p_before_time is null or (b.created_at, b.id) < (p_before_time, p_before_id))
    order by b.created_at desc, b.id desc
    limit 21;
end;
$$;

revoke all on function public.get_my_progress() from public, anon, authenticated, service_role;
revoke all on function public.get_my_practice_history(uuid, uuid, boolean, timestamptz, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.get_my_bookmarks(timestamptz, uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_my_progress() to authenticated;
grant execute on function public.get_my_practice_history(uuid, uuid, boolean, timestamptz, uuid)
  to authenticated;
grant execute on function public.get_my_bookmarks(timestamptz, uuid) to authenticated;

commit;
