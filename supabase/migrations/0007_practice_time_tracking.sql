begin;

create table public.practice_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  section_id uuid references public.sections(id) on delete set null,
  status text not null default 'ACTIVE'
    check (status in ('ACTIVE', 'COMPLETED', 'INTERRUPTED')),
  started_at timestamptz not null default clock_timestamp(),
  last_activity_at timestamptz not null default clock_timestamp(),
  ended_at timestamptz,
  active_question_id uuid references public.questions(id) on delete restrict,
  active_section_id uuid references public.sections(id) on delete restrict,
  active_view_token uuid,
  active_heartbeat_sequence bigint not null default 0
    check (active_heartbeat_sequence >= 0),
  last_heartbeat_at timestamptz,
  constraint practice_sessions_id_student_key unique (id, student_id),
  constraint practice_sessions_status_end_check check (
    (status = 'ACTIVE' and ended_at is null)
    or (status in ('COMPLETED', 'INTERRUPTED') and ended_at is not null)
  ),
  constraint practice_sessions_timestamps_check check (
    last_activity_at >= started_at
    and (ended_at is null or ended_at >= started_at)
  ),
  constraint practice_sessions_active_view_check check (
    (
      active_question_id is null
      and active_section_id is null
      and active_view_token is null
      and active_heartbeat_sequence = 0
      and last_heartbeat_at is null
    )
    or (
      active_question_id is not null
      and active_section_id is not null
      and active_view_token is not null
      and last_heartbeat_at is not null
    )
  )
);

create unique index practice_sessions_one_active_per_student_idx
  on public.practice_sessions(student_id)
  where status = 'ACTIVE';
create index practice_sessions_student_recent_idx
  on public.practice_sessions(student_id, started_at desc, id desc);
create index practice_sessions_student_interrupted_idx
  on public.practice_sessions(student_id, ended_at desc, id desc)
  where status = 'INTERRUPTED';

create table public.practice_question_times (
  student_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid not null,
  question_id uuid not null references public.questions(id) on delete restrict,
  section_id uuid not null references public.sections(id) on delete restrict,
  active_milliseconds bigint not null default 0
    check (active_milliseconds >= 0),
  first_active_at timestamptz not null,
  last_active_at timestamptz not null,
  primary key (session_id, question_id),
  constraint practice_question_times_session_student_fkey
    foreign key (session_id, student_id)
    references public.practice_sessions(id, student_id) on delete cascade,
  constraint practice_question_times_timestamps_check
    check (last_active_at >= first_active_at)
);

create index practice_question_times_student_section_idx
  on public.practice_question_times(student_id, section_id, question_id);
create index practice_question_times_student_question_idx
  on public.practice_question_times(student_id, question_id);
create index practice_question_times_student_session_idx
  on public.practice_question_times(student_id, session_id);

alter table public.practice_sessions enable row level security;
alter table public.practice_question_times enable row level security;

revoke all on table public.practice_sessions
  from public, anon, authenticated, service_role;
revoke all on table public.practice_question_times
  from public, anon, authenticated, service_role;
grant select (
  id, student_id, section_id, status, started_at, last_activity_at, ended_at
) on public.practice_sessions to authenticated;
grant select (
  student_id, session_id, question_id, section_id,
  active_milliseconds, first_active_at, last_active_at
) on public.practice_question_times to authenticated;

create policy practice_sessions_read_own on public.practice_sessions
  for select to authenticated
  using (student_id = (select auth.uid()));
create policy practice_question_times_read_own on public.practice_question_times
  for select to authenticated
  using (student_id = (select auth.uid()));

create function catalyst_private.accrue_practice_question_time(
  p_student_id uuid,
  p_session_id uuid,
  p_question_id uuid,
  p_section_id uuid,
  p_started_at timestamptz,
  p_ended_at timestamptz
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_elapsed_ms bigint := 0;
begin
  if p_student_id is distinct from auth.uid() then
    raise exception 'Practice session ownership required' using errcode = '42501';
  end if;
  if p_started_at is null or p_ended_at is null
    or p_ended_at <= p_started_at
    or p_ended_at > p_started_at + interval '30 seconds' then
    return 0;
  end if;

  v_elapsed_ms := least(
    pg_catalog.floor(extract(epoch from (p_ended_at - p_started_at)) * 1000)::bigint,
    20000
  );
  if v_elapsed_ms <= 0 then
    return 0;
  end if;

  insert into public.practice_question_times as existing (
    student_id, session_id, question_id, section_id,
    active_milliseconds, first_active_at, last_active_at
  ) values (
    p_student_id, p_session_id, p_question_id, p_section_id,
    v_elapsed_ms, p_started_at, p_ended_at
  )
  on conflict (session_id, question_id) do update
  set active_milliseconds = existing.active_milliseconds + excluded.active_milliseconds,
      last_active_at = greatest(existing.last_active_at, excluded.last_active_at);

  return v_elapsed_ms;
end;
$$;
revoke all on function catalyst_private.accrue_practice_question_time(
  uuid, uuid, uuid, uuid, timestamptz, timestamptz
) from public, anon, authenticated, service_role;

create function public.start_or_resume_practice_session(p_section_id uuid default null)
returns table (
  session_id uuid,
  status text,
  started_at timestamptz,
  ended_at timestamptz,
  last_activity_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := auth.uid();
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_session public.practice_sessions%rowtype;
begin
  if v_student_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_section_id is not null and not exists (
    select 1 from public.sections as s
    where s.id = p_section_id and s.is_active
  ) then
    raise exception 'Section is unavailable' using errcode = '22023';
  end if;

  perform p.id
  from public.profiles as p
  where p.id = v_student_id
  for update;
  if not found then
    raise exception 'Profile is unavailable' using errcode = '42501';
  end if;

  update public.practice_sessions as s
  set status = 'INTERRUPTED',
      ended_at = s.last_activity_at,
      active_question_id = null,
      active_section_id = null,
      active_view_token = null,
      active_heartbeat_sequence = 0,
      last_heartbeat_at = null
  where s.student_id = v_student_id
    and s.status = 'ACTIVE'
    and s.last_activity_at < v_now - interval '24 hours';

  select s.* into v_session
  from public.practice_sessions as s
  where s.student_id = v_student_id
    and s.status = 'ACTIVE'
  order by s.started_at desc, s.id desc
  limit 1
  for update;
  if found then
    update public.practice_sessions as s
    set last_activity_at = v_now
    where s.id = v_session.id
    returning s.* into v_session;
    return query select v_session.id, v_session.status, v_session.started_at,
      v_session.ended_at, v_session.last_activity_at;
    return;
  end if;

  insert into public.practice_sessions as s (student_id, section_id)
  values (v_student_id, p_section_id)
  returning s.* into v_session;
  return query select v_session.id, v_session.status, v_session.started_at,
    v_session.ended_at, v_session.last_activity_at;
end;
$$;
revoke all on function public.start_or_resume_practice_session(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.start_or_resume_practice_session(uuid)
  to authenticated;

create function public.resume_practice_session(p_session_id uuid)
returns table (
  session_id uuid,
  status text,
  started_at timestamptz,
  ended_at timestamptz,
  last_activity_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := auth.uid();
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_session public.practice_sessions%rowtype;
begin
  if v_student_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_session_id is null then
    raise exception 'Invalid practice session' using errcode = '22023';
  end if;

  perform p.id
  from public.profiles as p
  where p.id = v_student_id
  for update;
  if not found then
    raise exception 'Profile is unavailable' using errcode = '42501';
  end if;

  select s.* into v_session
  from public.practice_sessions as s
  where s.id = p_session_id and s.student_id = v_student_id
  for update;
  if not found then
    raise exception 'Practice session is unavailable' using errcode = '42501';
  end if;

  if v_session.status = 'ACTIVE'
    and v_session.last_activity_at < v_now - interval '24 hours' then
    update public.practice_sessions as s
    set status = 'INTERRUPTED',
        ended_at = s.last_activity_at,
        active_question_id = null,
        active_section_id = null,
        active_view_token = null,
        active_heartbeat_sequence = 0,
        last_heartbeat_at = null
    where s.id = v_session.id
    returning s.* into v_session;
  elsif v_session.status = 'ACTIVE' then
    raise exception 'Practice session is already active' using errcode = '22023';
  end if;

  if v_session.status is distinct from 'INTERRUPTED'
    or v_session.ended_at < v_now - interval '7 days' then
    raise exception 'Practice session is no longer recoverable' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.practice_sessions as active_session
    where active_session.student_id = v_student_id
      and active_session.status = 'ACTIVE'
      and active_session.id <> v_session.id
  ) then
    raise exception 'End the active practice session before resuming another'
      using errcode = '22023';
  end if;

  update public.practice_sessions as s
  set status = 'ACTIVE',
      ended_at = null,
      last_activity_at = v_now
  where s.id = v_session.id
  returning s.* into v_session;

  return query select v_session.id, v_session.status, v_session.started_at,
    v_session.ended_at, v_session.last_activity_at;
end;
$$;
revoke all on function public.resume_practice_session(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.resume_practice_session(uuid)
  to authenticated;

create function public.activate_practice_question(
  p_session_id uuid,
  p_question_id uuid,
  p_view_token uuid
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := auth.uid();
  v_session public.practice_sessions%rowtype;
  v_question_section_id uuid;
  v_now timestamptz;
  v_active_milliseconds bigint;
begin
  if v_student_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_session_id is null or p_question_id is null or p_view_token is null then
    raise exception 'Invalid practice timer request' using errcode = '22023';
  end if;

  select s.* into v_session
  from public.practice_sessions as s
  where s.id = p_session_id and s.student_id = v_student_id
  for update;
  if not found then
    raise exception 'Practice session is unavailable' using errcode = '42501';
  end if;
  if v_session.status is distinct from 'ACTIVE' then
    raise exception 'Practice session is no longer active' using errcode = '22023';
  end if;

  select q.section_id into v_question_section_id
  from public.questions as q
  where q.id = p_question_id and q.status = 'PUBLISHED'
  for share;
  if not found or catalyst_private.is_question_available(p_question_id) is distinct from true then
    raise exception 'Question is unavailable for practice' using errcode = 'P0002';
  end if;

  if v_session.active_question_id = p_question_id
    and v_session.active_view_token = p_view_token then
    select coalesce(pg_catalog.sum(t.active_milliseconds), 0)
    into v_active_milliseconds
    from public.practice_question_times as t
    where t.student_id = v_student_id
      and t.session_id = p_session_id
      and t.question_id = p_question_id;
    return v_active_milliseconds;
  end if;

  v_now := pg_catalog.clock_timestamp();
  perform catalyst_private.accrue_practice_question_time(
    v_student_id, v_session.id, v_session.active_question_id,
    v_session.active_section_id, v_session.last_heartbeat_at, v_now
  );

  update public.practice_sessions as s
  set section_id = case
        when s.section_id is distinct from v_question_section_id then null
        else s.section_id
      end,
      active_question_id = p_question_id,
      active_section_id = v_question_section_id,
      active_view_token = p_view_token,
      active_heartbeat_sequence = 0,
      last_heartbeat_at = v_now,
      last_activity_at = v_now
  where s.id = v_session.id;

  select coalesce(pg_catalog.sum(t.active_milliseconds), 0)
  into v_active_milliseconds
  from public.practice_question_times as t
  where t.student_id = v_student_id
    and t.session_id = p_session_id
    and t.question_id = p_question_id;
  return v_active_milliseconds;
end;
$$;
revoke all on function public.activate_practice_question(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.activate_practice_question(uuid, uuid, uuid)
  to authenticated;

create function public.heartbeat_practice_question(
  p_session_id uuid,
  p_view_token uuid,
  p_heartbeat_sequence bigint
)
returns table (accepted boolean, active_milliseconds bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := auth.uid();
  v_session public.practice_sessions%rowtype;
  v_now timestamptz;
begin
  if v_student_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_session_id is null or p_view_token is null
    or p_heartbeat_sequence is null
    or p_heartbeat_sequence < 1
    or p_heartbeat_sequence > 9007199254740991 then
    raise exception 'Invalid practice heartbeat' using errcode = '22023';
  end if;

  select s.* into v_session
  from public.practice_sessions as s
  where s.id = p_session_id and s.student_id = v_student_id
  for update;
  if not found then
    raise exception 'Practice session is unavailable' using errcode = '42501';
  end if;
  if v_session.status is distinct from 'ACTIVE' then
    return query select false, 0::bigint;
    return;
  end if;
  if v_session.active_view_token is distinct from p_view_token
    or v_session.active_question_id is null then
    return query select false, 0::bigint;
    return;
  end if;
  if p_heartbeat_sequence <= v_session.active_heartbeat_sequence then
    select coalesce(pg_catalog.sum(t.active_milliseconds), 0)
    into active_milliseconds
    from public.practice_question_times as t
    where t.student_id = v_student_id
      and t.session_id = p_session_id
      and t.question_id = v_session.active_question_id;
    return query select false, active_milliseconds;
    return;
  end if;

  v_now := pg_catalog.clock_timestamp();
  perform catalyst_private.accrue_practice_question_time(
    v_student_id, v_session.id, v_session.active_question_id,
    v_session.active_section_id, v_session.last_heartbeat_at, v_now
  );

  update public.practice_sessions as s
  set active_heartbeat_sequence = p_heartbeat_sequence,
      last_heartbeat_at = v_now,
      last_activity_at = v_now
  where s.id = v_session.id;

  select coalesce(pg_catalog.sum(t.active_milliseconds), 0)
  into active_milliseconds
  from public.practice_question_times as t
  where t.student_id = v_student_id
    and t.session_id = p_session_id
    and t.question_id = v_session.active_question_id;
  return query select true, active_milliseconds;
end;
$$;
revoke all on function public.heartbeat_practice_question(uuid, uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.heartbeat_practice_question(uuid, uuid, bigint)
  to authenticated;

create function public.pause_practice_question(
  p_session_id uuid,
  p_view_token uuid,
  p_heartbeat_sequence bigint
)
returns table (status text, active_milliseconds bigint, server_heartbeat_sequence bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := auth.uid();
  v_session public.practice_sessions%rowtype;
  v_question_id uuid;
  v_now timestamptz;
begin
  if v_student_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_session_id is null or p_view_token is null
    or p_heartbeat_sequence is null
    or p_heartbeat_sequence < 1
    or p_heartbeat_sequence > 9007199254740991 then
    raise exception 'Invalid practice pause' using errcode = '22023';
  end if;

  select s.* into v_session
  from public.practice_sessions as s
  where s.id = p_session_id and s.student_id = v_student_id
  for update;
  if not found then
    raise exception 'Practice session is unavailable' using errcode = '42501';
  end if;
  if v_session.status is distinct from 'ACTIVE' then
    return query select 'SESSION_INACTIVE'::text, null::bigint, null::bigint;
    return;
  end if;
  if v_session.active_question_id is null then
    return query select 'NO_ACTIVE_QUESTION'::text, null::bigint, null::bigint;
    return;
  end if;
  if v_session.active_view_token is distinct from p_view_token then
    return query select 'TOKEN_MISMATCH'::text, null::bigint, null::bigint;
    return;
  end if;
  if p_heartbeat_sequence <= v_session.active_heartbeat_sequence then
    return query select 'STALE_SEQUENCE'::text, null::bigint, v_session.active_heartbeat_sequence;
    return;
  end if;

  v_question_id := v_session.active_question_id;
  v_now := pg_catalog.clock_timestamp();
  perform catalyst_private.accrue_practice_question_time(
    v_student_id, v_session.id, v_question_id,
    v_session.active_section_id, v_session.last_heartbeat_at, v_now
  );

  update public.practice_sessions as s
  set active_question_id = null,
      active_section_id = null,
      active_view_token = null,
      active_heartbeat_sequence = 0,
      last_heartbeat_at = null,
      last_activity_at = v_now
  where s.id = v_session.id;

  select coalesce(pg_catalog.sum(t.active_milliseconds), 0)
  into active_milliseconds
  from public.practice_question_times as t
  where t.student_id = v_student_id
    and t.session_id = p_session_id
    and t.question_id = v_question_id;
  return query select 'PAUSED'::text, active_milliseconds, null::bigint;
end;
$$;
revoke all on function public.pause_practice_question(uuid, uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.pause_practice_question(uuid, uuid, bigint)
  to authenticated;

create function public.complete_practice_session(p_session_id uuid)
returns table (status text, ended_at timestamptz, active_milliseconds bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := auth.uid();
  v_session public.practice_sessions%rowtype;
  v_now timestamptz;
  v_question_id uuid;
  v_active_milliseconds bigint := 0;
begin
  if v_student_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_session_id is null then
    raise exception 'Invalid practice session' using errcode = '22023';
  end if;

  select s.* into v_session
  from public.practice_sessions as s
  where s.id = p_session_id and s.student_id = v_student_id
  for update;
  if not found then
    raise exception 'Practice session is unavailable' using errcode = '42501';
  end if;
  if v_session.status = 'COMPLETED' then
    return query select v_session.status, v_session.ended_at, v_active_milliseconds;
    return;
  end if;
  if v_session.status is distinct from 'ACTIVE' then
    raise exception 'Practice session cannot be completed' using errcode = '22023';
  end if;

  v_now := pg_catalog.clock_timestamp();
  v_question_id := v_session.active_question_id;
  perform catalyst_private.accrue_practice_question_time(
    v_student_id, v_session.id, v_session.active_question_id,
    v_session.active_section_id, v_session.last_heartbeat_at, v_now
  );

  update public.practice_sessions as s
  set status = 'COMPLETED',
      ended_at = v_now,
      last_activity_at = v_now,
      active_question_id = null,
      active_section_id = null,
      active_view_token = null,
      active_heartbeat_sequence = 0,
      last_heartbeat_at = null
  where s.id = v_session.id
  returning s.* into v_session;

  if v_question_id is not null then
    select coalesce(pg_catalog.sum(t.active_milliseconds), 0)
    into v_active_milliseconds
    from public.practice_question_times as t
    where t.student_id = v_student_id
      and t.session_id = p_session_id
      and t.question_id = v_question_id;
  end if;
  return query select v_session.status, v_session.ended_at, v_active_milliseconds;
end;
$$;
revoke all on function public.complete_practice_session(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.complete_practice_session(uuid)
  to authenticated;

create function public.get_my_practice_time_analytics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := auth.uid();
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_result jsonb;
begin
  if v_student_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  with my_times as materialized (
    select t.session_id, t.question_id, t.section_id,
      t.active_milliseconds, t.last_active_at
    from public.practice_question_times as t
    where t.student_id = v_student_id
  ),
  section_totals as (
    select s.id, s.name, s.slug, s.display_order,
      pg_catalog.sum(t.active_milliseconds) as active_milliseconds
    from my_times as t
    join public.sections as s on s.id = t.section_id
    group by s.id, s.name, s.slug, s.display_order
  ),
  question_totals as (
    select t.question_id, pg_catalog.sum(t.active_milliseconds) as active_milliseconds
    from my_times as t
    group by t.question_id
  ),
  session_totals as (
    select t.session_id, pg_catalog.sum(t.active_milliseconds) as active_milliseconds
    from my_times as t
    group by t.session_id
  )
  select pg_catalog.jsonb_build_object(
    'total_active_milliseconds',
      (select pg_catalog.sum(t.active_milliseconds) from my_times as t),
    'average_active_milliseconds_per_attempted_question',
      (
        select pg_catalog.floor(
          pg_catalog.sum(coalesce(qt.active_milliseconds, 0))::numeric
          / nullif(pg_catalog.count(*), 0)
        )::bigint
        from (
          select distinct a.question_id
          from public.question_attempts as a
          where a.student_id = v_student_id
        ) as attempted
        left join question_totals as qt
          on qt.question_id = attempted.question_id
      ),
    'section_times',
      coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'section_id', st.id,
            'section_name', st.name,
            'section_slug', st.slug,
            'active_milliseconds', st.active_milliseconds
          )
          order by st.display_order, st.id
        )
        from section_totals as st
      ), '[]'::jsonb),
    'recent_sessions',
      coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'session_id', s.id,
            'status', case
              when s.status = 'ACTIVE'
                and s.last_activity_at < v_now - interval '24 hours'
                then 'INTERRUPTED'
              else s.status
            end,
            'section_id', s.section_id,
            'section_name', section.name,
            'started_at', s.started_at,
            'ended_at', case
              when s.status = 'ACTIVE'
                and s.last_activity_at < v_now - interval '24 hours'
                then s.last_activity_at
              else s.ended_at
            end,
            'recoverable', (
              s.status = 'INTERRUPTED'
              and s.ended_at >= v_now - interval '7 days'
            ) or (
              s.status = 'ACTIVE'
              and s.last_activity_at < v_now - interval '24 hours'
              and s.last_activity_at >= v_now - interval '7 days'
            ),
            'wall_milliseconds', greatest(
              0,
              pg_catalog.floor(extract(epoch from (
                coalesce(
                  case
                    when s.status = 'ACTIVE'
                      and s.last_activity_at < v_now - interval '24 hours'
                      then s.last_activity_at
                    else s.ended_at
                  end,
                  v_now
                ) - s.started_at
              )) * 1000)::bigint
            ),
            'active_milliseconds', st.active_milliseconds
          )
          order by s.started_at desc, s.id desc
        )
        from (
          select own_session.*
          from public.practice_sessions as own_session
          where own_session.student_id = v_student_id
          order by own_session.started_at desc, own_session.id desc
          limit 10
        ) as s
        left join public.sections as section on section.id = s.section_id
        left join session_totals as st on st.session_id = s.id
      ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;
revoke all on function public.get_my_practice_time_analytics()
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_practice_time_analytics()
  to authenticated;

create function public.get_my_question_practice_times(p_question_ids uuid[])
returns table (
  question_id uuid,
  active_milliseconds bigint,
  session_count bigint,
  last_active_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := auth.uid();
begin
  if v_student_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_question_ids is null or pg_catalog.cardinality(p_question_ids) = 0 then
    return;
  end if;
  if pg_catalog.cardinality(p_question_ids) > 20
    or exists (
      select 1 from pg_catalog.unnest(p_question_ids) as requested(id)
      where requested.id is null
    ) then
    raise exception 'Invalid question list' using errcode = '22023';
  end if;

  return query
  select t.question_id,
    pg_catalog.sum(t.active_milliseconds)::bigint,
    pg_catalog.count(distinct t.session_id),
    pg_catalog.max(t.last_active_at)
  from public.practice_question_times as t
  where t.student_id = v_student_id
    and t.question_id = any(p_question_ids)
  group by t.question_id;
end;
$$;
revoke all on function public.get_my_question_practice_times(uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_question_practice_times(uuid[])
  to authenticated;

commit;
