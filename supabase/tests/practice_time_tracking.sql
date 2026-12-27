\set ON_ERROR_STOP on
\ir test_database_guard.sql

-- Run only against an isolated database after migrations 0001-0007 and auth_stub.sql.
begin;
create schema practice_time_test;
grant usage on schema practice_time_test to authenticated;

create function practice_time_test.assert_true(ok boolean, description text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then
    raise exception 'Assertion failed: %', description;
  end if;
end;
$$;

create function practice_time_test.expect_error(command text, expected_state text)
returns void language plpgsql as $$
declare
  actual_state text;
begin
  begin
    execute command;
  exception when others then
    actual_state := sqlstate;
  end;
  if actual_state is distinct from expected_state then
    raise exception 'Expected SQLSTATE %, got % for %',
      expected_state, actual_state, command;
  end if;
end;
$$;
grant execute on all functions in schema practice_time_test to authenticated;

insert into auth.users (id, raw_user_meta_data) values
  ('88888888-8888-4888-8888-888888888801', '{}'),
  ('88888888-8888-4888-8888-888888888802', '{}'),
  ('88888888-8888-4888-8888-888888888811', '{}');

insert into public.questions (id, section_id, topic_id, title, question_text, question_type, difficulty)
select '88888888-8888-4888-8888-888888888803', s.id, t.id,
  'Time tracking fixture', 'Compute five.', 'TITA', 'EASY'
from public.sections as s
join public.topics as t on t.section_id = s.id and t.slug = 'arithmetic' and t.parent_id is null
where s.slug = 'qa';
insert into public.question_answers (question_id, correct_answer, explanation)
values ('88888888-8888-4888-8888-888888888803', '5', 'Five is the answer.');
update public.questions
set status = 'PUBLISHED'
where id = '88888888-8888-4888-8888-888888888803';

insert into public.questions (id, section_id, topic_id, title, question_text, question_type, difficulty)
select '88888888-8888-4888-8888-888888888804', s.id, t.id,
  'Second time fixture', 'Compute six.', 'TITA', 'EASY'
from public.sections as s
join public.topics as t on t.section_id = s.id and t.slug = 'arithmetic' and t.parent_id is null
where s.slug = 'qa';
insert into public.question_answers (question_id, correct_answer)
values ('88888888-8888-4888-8888-888888888804', '6');
update public.questions
set status = 'PUBLISHED'
where id = '88888888-8888-4888-8888-888888888804';

insert into public.questions (id, section_id, topic_id, title, question_text, question_type, difficulty)
select fixture.id, s.id, t.id, 'Average fixture', 'Compute one.', 'TITA', 'EASY'
from public.sections as s
join public.topics as t on t.section_id = s.id and t.slug = 'arithmetic' and t.parent_id is null
cross join (values
  ('88888888-8888-4888-8888-888888888812'::uuid),
  ('88888888-8888-4888-8888-888888888813'::uuid),
  ('88888888-8888-4888-8888-888888888814'::uuid)
) as fixture(id)
where s.slug = 'qa';
insert into public.question_answers (question_id, correct_answer)
select id, '1' from public.questions
where id in (
  '88888888-8888-4888-8888-888888888812',
  '88888888-8888-4888-8888-888888888813',
  '88888888-8888-4888-8888-888888888814'
);
update public.questions
set status = 'PUBLISHED'
where id in (
  '88888888-8888-4888-8888-888888888812',
  '88888888-8888-4888-8888-888888888813',
  '88888888-8888-4888-8888-888888888814'
);

select practice_time_test.assert_true(
  not has_table_privilege('authenticated', 'public.practice_sessions', 'insert')
    and not has_table_privilege('authenticated', 'public.practice_sessions', 'update')
    and not has_table_privilege('authenticated', 'public.practice_sessions', 'delete')
    and not has_table_privilege('authenticated', 'public.practice_question_times', 'insert')
    and not has_table_privilege('authenticated', 'public.practice_question_times', 'update')
    and not has_table_privilege('authenticated', 'public.practice_question_times', 'delete'),
  'authenticated students cannot directly write sessions or trusted totals'
);
select practice_time_test.assert_true(
  not has_function_privilege('anon', 'public.start_or_resume_practice_session(uuid)', 'execute')
    and not has_function_privilege('service_role', 'public.heartbeat_practice_question(uuid,uuid,bigint)', 'execute')
    and has_function_privilege('authenticated', 'public.complete_practice_session(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.pause_practice_question(uuid,uuid,bigint)', 'execute')
    and not has_function_privilege('anon', 'public.pause_practice_question(uuid,uuid,bigint)', 'execute')
    and not has_function_privilege('service_role', 'public.pause_practice_question(uuid,uuid,bigint)', 'execute')
    and exists (
      select 1 from pg_catalog.pg_proc as p
      where p.oid = 'public.pause_practice_question(uuid,uuid,bigint)'::regprocedure
        and p.prosecdef and p.proconfig @> array['search_path=""']
    )
    and not has_function_privilege('authenticated',
      'catalyst_private.accrue_practice_question_time(uuid,uuid,uuid,uuid,timestamptz,timestamptz)',
      'execute')
    and not exists (
      select 1
      from pg_catalog.pg_proc as p
      cross join lateral pg_catalog.aclexplode(p.proacl) as acl
      where p.oid = 'public.complete_practice_session(uuid)'::regprocedure
        and acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
    ),
  'RPC execution is restricted and the private accumulator is not callable by clients'
);

set local role authenticated;
set local "request.jwt.claim.sub" = '88888888-8888-4888-8888-888888888801';
set local "request.jwt.claims" = '{"sub":"88888888-8888-4888-8888-888888888801","role":"authenticated"}';

select session_id as first_session_id
from public.start_or_resume_practice_session(
  (select id from public.sections where slug = 'qa')
) \gset
select practice_time_test.assert_true(
  (select session_id = :'first_session_id'::uuid
   from public.start_or_resume_practice_session(null)),
  'navigation reuses the active session'
);
select practice_time_test.assert_true(
  (select count(*) = 1 from public.practice_sessions where id = :'first_session_id'::uuid),
  'student can read own session'
);
select practice_time_test.expect_error(
  'select active_view_token from public.practice_sessions where id = '''
    || :'first_session_id' || '''::uuid',
  '42501'
);
select practice_time_test.expect_error(
  'update public.practice_question_times set active_milliseconds = 999999',
  '42501'
);

select practice_time_test.assert_true(
  (select status = 'NO_ACTIVE_QUESTION' and active_milliseconds is null
      and server_heartbeat_sequence is null
   from public.pause_practice_question(
     :'first_session_id'::uuid, '88888888-8888-4888-8888-888888888805', 1
   )),
  'pause reports no active question'
);
select public.activate_practice_question(
  :'first_session_id'::uuid,
  '88888888-8888-4888-8888-888888888803',
  '88888888-8888-4888-8888-888888888805'
);
select pg_catalog.pg_sleep(1.1);
select accepted as first_heartbeat_accepted, active_milliseconds as first_heartbeat_ms
from public.heartbeat_practice_question(
  :'first_session_id'::uuid,
  '88888888-8888-4888-8888-888888888805',
  1
) \gset
select practice_time_test.assert_true(
  :'first_heartbeat_accepted'::boolean and :'first_heartbeat_ms'::bigint between 900 and 20000,
  'server time is measured and capped for the first heartbeat'
);
select pg_catalog.pg_sleep(0.1);
select practice_time_test.assert_true(
  (select not accepted and active_milliseconds = :'first_heartbeat_ms'::bigint
   from public.heartbeat_practice_question(
     :'first_session_id'::uuid,
     '88888888-8888-4888-8888-888888888805',
     1
   )),
  'duplicate heartbeat sequence cannot add time'
);

reset role;
update public.practice_sessions
set last_heartbeat_at = pg_catalog.clock_timestamp() - interval '61 seconds',
    active_heartbeat_sequence = 1
where id = :'first_session_id'::uuid;
set local role authenticated;
set local "request.jwt.claim.sub" = '88888888-8888-4888-8888-888888888801';
select practice_time_test.assert_true(
  (select accepted and active_milliseconds = :'first_heartbeat_ms'::bigint
   from public.heartbeat_practice_question(
     :'first_session_id'::uuid,
     '88888888-8888-4888-8888-888888888805',
     2
   )),
  'delayed heartbeat resets its server baseline without crediting a stale interval'
);

reset role;
update public.practice_sessions
set last_heartbeat_at = pg_catalog.clock_timestamp() - interval '25 seconds',
    active_heartbeat_sequence = 2
where id = :'first_session_id'::uuid;
set local role authenticated;
set local "request.jwt.claim.sub" = '88888888-8888-4888-8888-888888888801';
select practice_time_test.assert_true(
  (select accepted
      and active_milliseconds = :'first_heartbeat_ms'::bigint + 20000
   from public.heartbeat_practice_question(
     :'first_session_id'::uuid,
     '88888888-8888-4888-8888-888888888805',
     3
   )),
  'accepted heartbeat duration is capped at twenty seconds'
);

select public.activate_practice_question(
  :'first_session_id'::uuid,
  '88888888-8888-4888-8888-888888888804',
  '88888888-8888-4888-8888-888888888806'
);
select pg_catalog.pg_sleep(0.1);
select public.activate_practice_question(
  :'first_session_id'::uuid,
  '88888888-8888-4888-8888-888888888803',
  '88888888-8888-4888-8888-888888888807'
);
select practice_time_test.assert_true(
  (select count(*) = 1 from public.practice_question_times
   where session_id = :'first_session_id'::uuid
     and question_id = '88888888-8888-4888-8888-888888888803')
    and (select count(*) = 1 from public.practice_question_times
      where session_id = :'first_session_id'::uuid
        and question_id = '88888888-8888-4888-8888-888888888804'),
  'navigation and revisiting accumulate one row per question in one session'
);

select practice_time_test.assert_true(
  (select status = 'TOKEN_MISMATCH' and active_milliseconds is null and server_heartbeat_sequence is null
   from public.pause_practice_question(
     :'first_session_id'::uuid, '88888888-8888-4888-8888-888888888805', 1
   )),
  'old token cannot pause the newer view'
);
select practice_time_test.assert_true(
  (select accepted from public.heartbeat_practice_question(
    :'first_session_id'::uuid, '88888888-8888-4888-8888-888888888807', 5
  )),
  'newer token remains active after an old pause request'
);
select practice_time_test.assert_true(
  (select status = 'STALE_SEQUENCE' and server_heartbeat_sequence = 5 and active_milliseconds is null
   from public.pause_practice_question(
     :'first_session_id'::uuid, '88888888-8888-4888-8888-888888888807', 1
   )),
  'stale pause reports the current sequence for the matching active token'
);
select practice_time_test.assert_true(
  (select status = 'PAUSED' and active_milliseconds > 0 and server_heartbeat_sequence is null
   from public.pause_practice_question(
     :'first_session_id'::uuid, '88888888-8888-4888-8888-888888888807', 6
   )),
  'retrying after the reported sequence pauses the same token'
);
select practice_time_test.assert_true(
  (select not accepted from public.heartbeat_practice_question(
    :'first_session_id'::uuid,
    '88888888-8888-4888-8888-888888888807',
    2
  )),
  'a paused view cannot accrue hidden time'
);

select practice_time_test.assert_true(
  (select is_correct from public.submit_question_attempt(
    '88888888-8888-4888-8888-888888888803',
    '88888888-8888-4888-8888-888888888808',
    null,
    '5'
  )),
  'time tracking does not change attempt evaluation'
);
select practice_time_test.assert_true(
  (select total_active_milliseconds > 0
      and average_active_milliseconds_per_attempted_question > 0
      and jsonb_array_length(section_times) = 1
      and section_times->0->>'section_slug' = 'qa'
   from (
     select
       (analytics->>'total_active_milliseconds')::bigint as total_active_milliseconds,
       (analytics->>'average_active_milliseconds_per_attempted_question')::bigint
         as average_active_milliseconds_per_attempted_question,
       analytics->'section_times' as section_times
     from (select public.get_my_practice_time_analytics() as analytics) as result
   ) as totals),
  'server analytics aggregate active time and group it by section'
);

select public.activate_practice_question(
  :'first_session_id'::uuid,
  '88888888-8888-4888-8888-888888888803',
  '88888888-8888-4888-8888-888888888810'
);
reset role;
update public.questions
set status = 'ARCHIVED'
where id = '88888888-8888-4888-8888-888888888803';
set constraints all immediate;
set local role authenticated;
set local "request.jwt.claim.sub" = '88888888-8888-4888-8888-888888888801';
select practice_time_test.assert_true(
  (select accepted and active_milliseconds > :'first_heartbeat_ms'::bigint
   from public.heartbeat_practice_question(
     :'first_session_id'::uuid,
     '88888888-8888-4888-8888-888888888810',
     1
   )),
  'active session may persist time for a question archived during the session'
);

set local "request.jwt.claim.sub" = '88888888-8888-4888-8888-888888888802';
set local "request.jwt.claims" = '{"sub":"88888888-8888-4888-8888-888888888802","role":"authenticated"}';
select practice_time_test.expect_error(
  'select public.heartbeat_practice_question('''
    || :'first_session_id' || '''::uuid, ''88888888-8888-4888-8888-888888888807'', 3)',
  '42501'
);
select practice_time_test.expect_error(
  'select public.complete_practice_session(''' || :'first_session_id' || '''::uuid)',
  '42501'
);
select practice_time_test.expect_error(
  'select public.pause_practice_question(''' || :'first_session_id'
    || '''::uuid, ''88888888-8888-4888-8888-888888888807''::uuid, 7)',
  '42501'
);
select practice_time_test.assert_true(
  (select count(*) = 0 from public.practice_sessions where id = :'first_session_id'::uuid)
    and (select count(*) = 0 from public.practice_question_times
      where session_id = :'first_session_id'::uuid),
  'another student cannot read the session or time rows'
);
select practice_time_test.assert_true(
  (select total_active_milliseconds is null
      and average_active_milliseconds_per_attempted_question is null
      and jsonb_array_length(section_times) = 0
      and jsonb_array_length(recent_sessions) = 0
   from (
     select
       analytics->>'total_active_milliseconds' as total_active_milliseconds,
       analytics->>'average_active_milliseconds_per_attempted_question'
         as average_active_milliseconds_per_attempted_question,
       analytics->'section_times' as section_times,
       analytics->'recent_sessions' as recent_sessions
     from (select public.get_my_practice_time_analytics() as analytics) as result
   ) as empty_data),
  'analytics returns empty values for a different student'
);
select practice_time_test.assert_true(
  (select count(*) = 0 from public.question_answers),
  'time and analytics RPCs do not expose answer keys'
);

set local "request.jwt.claim.sub" = '88888888-8888-4888-8888-888888888811';
set local "request.jwt.claims" = '{"sub":"88888888-8888-4888-8888-888888888811","role":"authenticated"}';
select practice_time_test.assert_true(
  (select data ? 'average_active_milliseconds_per_attempted_question'
    and data->'average_active_milliseconds_per_attempted_question' = 'null'::jsonb
   from (select public.get_my_practice_time_analytics() as data) as result),
  'no attempted questions returns a JSON null average'
);
select public.submit_question_attempt(
  '88888888-8888-4888-8888-888888888812', '88888888-8888-4888-8888-888888888815', null, '1'
);
select public.submit_question_attempt(
  '88888888-8888-4888-8888-888888888812', '88888888-8888-4888-8888-888888888816', null, '1'
);
select public.submit_question_attempt(
  '88888888-8888-4888-8888-888888888813', '88888888-8888-4888-8888-888888888817', null, '1'
);
select public.submit_question_attempt(
  '88888888-8888-4888-8888-888888888814', '88888888-8888-4888-8888-888888888818', null, '1'
);
select practice_time_test.assert_true(
  (public.get_my_practice_time_analytics()->>'average_active_milliseconds_per_attempted_question')::bigint = 0,
  'attempted questions without recorded time yield a zero average'
);
select session_id as average_session_id
from public.start_or_resume_practice_session(null) \gset
reset role;
insert into public.practice_question_times (
  student_id, session_id, question_id, section_id,
  active_milliseconds, first_active_at, last_active_at
)
select '88888888-8888-4888-8888-888888888811', :'average_session_id'::uuid,
  fixture.question_id, s.id, fixture.milliseconds,
  pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp()
from public.sections as s
cross join (values
  ('88888888-8888-4888-8888-888888888812'::uuid, 60000::bigint),
  ('88888888-8888-4888-8888-888888888813'::uuid, 30000::bigint)
) as fixture(question_id, milliseconds)
where s.slug = 'qa';
set local role authenticated;
set local "request.jwt.claim.sub" = '88888888-8888-4888-8888-888888888811';
select practice_time_test.assert_true(
  (public.get_my_practice_time_analytics()->>'average_active_milliseconds_per_attempted_question')::bigint = 30000,
  'average includes distinct attempted questions without time as zero'
);

set local "request.jwt.claim.sub" = '88888888-8888-4888-8888-888888888801';
set local "request.jwt.claims" = '{"sub":"88888888-8888-4888-8888-888888888801","role":"authenticated"}';
select status as completed_status, ended_at as completed_at, active_milliseconds as final_question_ms
from public.complete_practice_session(:'first_session_id'::uuid) \gset
select practice_time_test.assert_true(
  :'completed_status' = 'COMPLETED' and :'completed_at' is not null,
  'explicit end completes the session and records its end time'
);
select practice_time_test.assert_true(
  (select not accepted from public.heartbeat_practice_question(
    :'first_session_id'::uuid,
    '88888888-8888-4888-8888-888888888807',
    2
  )),
  'completed session rejects further heartbeats'
);
select practice_time_test.assert_true(
  (select status = 'COMPLETED' and ended_at is not null
   from public.practice_sessions where id = :'first_session_id'::uuid),
  'completion is persisted'
);
select practice_time_test.assert_true(
  (select status = 'SESSION_INACTIVE' and active_milliseconds is null and server_heartbeat_sequence is null
   from public.pause_practice_question(
     :'first_session_id'::uuid, '88888888-8888-4888-8888-888888888807', 7
   )),
  'pause reports a completed session as inactive'
);

set local "request.jwt.claim.sub" = '88888888-8888-4888-8888-888888888801';
select practice_time_test.assert_true(
  (select count(*) = 1
   from public.get_my_question_practice_times(
     array['88888888-8888-4888-8888-888888888803'::uuid]
   ))
    and (select not question_visible and question_title is null
      from public.get_my_practice_history(null, null, null, null, null)
      where question_id = '88888888-8888-4888-8888-888888888803'),
  'time and historical attempt snapshots survive question archival'
);
select session_id as recovery_session_id
from public.start_or_resume_practice_session(null) \gset
reset role;
update public.practice_sessions
set started_at = pg_catalog.clock_timestamp() - interval '26 hours',
    last_activity_at = pg_catalog.clock_timestamp() - interval '25 hours'
where id = :'recovery_session_id'::uuid;
set local role authenticated;
set local "request.jwt.claim.sub" = '88888888-8888-4888-8888-888888888801';
select practice_time_test.assert_true(
  exists (
    select 1
    from (select public.get_my_practice_time_analytics() as data) as analytics
    cross join lateral pg_catalog.jsonb_array_elements(
      analytics.data->'recent_sessions'
    ) as session(item)
    where session.item->>'session_id' = :'recovery_session_id'
      and session.item->>'status' = 'INTERRUPTED'
      and (session.item->>'recoverable')::boolean
  ),
  'abandoned sessions are displayed as interrupted and recoverable'
);
select practice_time_test.assert_true(
  (select session_id = :'recovery_session_id'::uuid and status = 'ACTIVE' and ended_at is null
   from public.resume_practice_session(:'recovery_session_id'::uuid)),
  'interrupted session is recovered within the seven-day recovery window'
);
select practice_time_test.expect_error(
  'select public.activate_practice_question('''
    || :'recovery_session_id' || '''::uuid, ''88888888-8888-4888-8888-888888888803'', '
    || '''88888888-8888-4888-8888-888888888809''::uuid)',
  'P0002'
);
reset role;
update public.practice_sessions
set started_at = pg_catalog.clock_timestamp() - interval '10 days',
    last_activity_at = pg_catalog.clock_timestamp() - interval '9 days'
where id = :'recovery_session_id'::uuid;
set local role authenticated;
set local "request.jwt.claim.sub" = '88888888-8888-4888-8888-888888888801';
select session_id as fresh_session_id
from public.start_or_resume_practice_session(null) \gset
select practice_time_test.assert_true(
  :'fresh_session_id'::uuid <> :'recovery_session_id'::uuid
    and (select status = 'INTERRUPTED'
      from public.practice_sessions where id = :'recovery_session_id'::uuid),
  'sessions older than the recovery window are interrupted and not resumed automatically'
);
select practice_time_test.expect_error(
  'select public.resume_practice_session(''' || :'recovery_session_id' || '''::uuid)',
  '22023'
);

select practice_time_test.assert_true(
  (select count(*) = 1 from public.question_attempts
   where student_id = '88888888-8888-4888-8888-888888888801'
     and question_id = '88888888-8888-4888-8888-888888888803')
    and (select count(*) > 0 from public.practice_question_times
      where session_id = :'first_session_id'::uuid
        and question_id = '88888888-8888-4888-8888-888888888803'),
  'attempt and question-time records remain stored after archival and recovery'
);

rollback;
select 'Practice time tracking assertions passed' as result;
