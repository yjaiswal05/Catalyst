\set ON_ERROR_STOP on
\ir test_database_guard.sql

-- Run only against an isolated database after migrations 0001-0007 and auth_stub.sql.
-- dblink uses real independent PostgreSQL sessions and requires local connections.
create extension if not exists dblink;

insert into auth.users (id, raw_user_meta_data)
values ('99999999-9999-4999-8999-999999999901', '{}');

insert into public.questions (id, section_id, topic_id, title, question_text, question_type, difficulty)
select '99999999-9999-4999-8999-999999999902', s.id, t.id,
  'Concurrent timer fixture', 'Compute seven.', 'TITA', 'EASY'
from public.sections as s
join public.topics as t on t.section_id = s.id and t.slug = 'arithmetic' and t.parent_id is null
where s.slug = 'qa';
insert into public.question_answers (question_id, correct_answer)
values ('99999999-9999-4999-8999-999999999902', '7');
update public.questions
set status = 'PUBLISHED'
where id = '99999999-9999-4999-8999-999999999902';

create temporary table time_concurrency_session (id uuid);
create function pg_temp.assert_time_test(ok boolean, description text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then
    raise exception 'Assertion failed: %', description;
  end if;
end;
$$;

do $$
declare
  v_section_id uuid;
  v_session_a uuid;
  v_session_b uuid;
  v_connection text;
  v_waiting boolean := false;
  v_attempt integer;
begin
  select s.id into v_section_id
  from public.sections as s
  where s.slug = 'qa';

  v_connection := 'host=127.0.0.1 port=' || pg_catalog.current_setting('port')
    || ' dbname=' || pg_catalog.current_database() || ' user=' || current_user;
  perform public.dblink_connect('time_start_a',
    v_connection || ' application_name=catalyst_time_start_a');
  perform public.dblink_connect('time_start_b',
    v_connection || ' application_name=catalyst_time_start_b');
  perform public.dblink_exec('time_start_a', 'set role authenticated');
  perform public.dblink_exec('time_start_a',
    'set "request.jwt.claim.sub" = ''99999999-9999-4999-8999-999999999901''');
  perform public.dblink_exec('time_start_b', 'set role authenticated');
  perform public.dblink_exec('time_start_b',
    'set "request.jwt.claim.sub" = ''99999999-9999-4999-8999-999999999901''');

  perform public.dblink_exec('time_start_a', 'begin');
  select result.session_id into v_session_a
  from public.dblink('time_start_a', pg_catalog.format(
    'select session_id from public.start_or_resume_practice_session(%L::uuid)',
    v_section_id
  )) as result(session_id uuid);

  if public.dblink_send_query('time_start_b', pg_catalog.format(
    'select session_id from public.start_or_resume_practice_session(%L::uuid)',
    v_section_id
  )) <> 1 then
    raise exception 'Could not start concurrent session recovery';
  end if;
  for v_attempt in 1..100 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    select exists (
      select 1 from pg_catalog.pg_stat_activity as activity
      where activity.application_name = 'catalyst_time_start_b'
        and activity.wait_event_type = 'Lock'
    ) into v_waiting;
    exit when v_waiting;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if not v_waiting then
    raise exception 'Concurrent session creation did not serialize on the profile lock';
  end if;

  perform public.dblink_exec('time_start_a', 'commit');
  select result.session_id into v_session_b
  from public.dblink_get_result('time_start_b') as result(session_id uuid);
  perform result.value
  from public.dblink_get_result('time_start_b') as result(value text);
  if v_session_a is distinct from v_session_b then
    raise exception 'Concurrent session start created more than one active session';
  end if;

  insert into pg_temp.time_concurrency_session(id) values (v_session_a);
  perform public.dblink_disconnect('time_start_a');
  perform public.dblink_disconnect('time_start_b');
end;
$$;

select id as session_id from pg_temp.time_concurrency_session \gset

set role authenticated;
set "request.jwt.claim.sub" = '99999999-9999-4999-8999-999999999901';
select public.activate_practice_question(
  :'session_id'::uuid,
  '99999999-9999-4999-8999-999999999902',
  '99999999-9999-4999-8999-999999999903'
);
reset role;

update public.practice_sessions
set last_heartbeat_at = pg_catalog.clock_timestamp() - interval '2 seconds'
where id = :'session_id'::uuid;

do $$
declare
  v_connection text;
  v_session_id uuid;
  v_waiting boolean := false;
  v_attempt integer;
  v_accepted_a boolean;
  v_accepted_b boolean;
  v_milliseconds_a bigint;
  v_milliseconds_b bigint;
begin
  v_connection := 'host=127.0.0.1 port=' || pg_catalog.current_setting('port')
    || ' dbname=' || pg_catalog.current_database() || ' user=' || current_user;
  perform public.dblink_connect('time_heartbeat_a',
    v_connection || ' application_name=catalyst_time_heartbeat_a');
  perform public.dblink_connect('time_heartbeat_b',
    v_connection || ' application_name=catalyst_time_heartbeat_b');
  perform public.dblink_exec('time_heartbeat_a', 'set role authenticated');
  perform public.dblink_exec('time_heartbeat_a',
    'set "request.jwt.claim.sub" = ''99999999-9999-4999-8999-999999999901''');
  perform public.dblink_exec('time_heartbeat_b', 'set role authenticated');
  perform public.dblink_exec('time_heartbeat_b',
    'set "request.jwt.claim.sub" = ''99999999-9999-4999-8999-999999999901''');
  select id into v_session_id from pg_temp.time_concurrency_session;
  perform public.dblink_exec('time_heartbeat_a', 'begin');
  perform public.dblink_exec('time_heartbeat_a', 'reset role');
  perform result.id
  from public.dblink('time_heartbeat_a', pg_catalog.format(
    'select id from public.practice_sessions where id = %L::uuid for update',
    v_session_id
  )) as result(id uuid);
  perform public.dblink_exec('time_heartbeat_a', 'set role authenticated');

  if public.dblink_send_query('time_heartbeat_a', pg_catalog.format(
    'select accepted, active_milliseconds from public.heartbeat_practice_question(%L::uuid, %L::uuid, 1)',
    v_session_id,
    '99999999-9999-4999-8999-999999999903'
  )) <> 1
    or public.dblink_send_query('time_heartbeat_b', pg_catalog.format(
      'select accepted, active_milliseconds from public.heartbeat_practice_question(%L::uuid, %L::uuid, 1)',
      v_session_id,
      '99999999-9999-4999-8999-999999999903'
    )) <> 1 then
    raise exception 'Could not start competing heartbeat requests';
  end if;

  for v_attempt in 1..100 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    select exists (
      select 1 from pg_catalog.pg_stat_activity as activity
      where activity.application_name = 'catalyst_time_heartbeat_b'
        and activity.wait_event_type = 'Lock'
    ) into v_waiting;
    exit when v_waiting;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if not v_waiting then
    raise exception 'Second heartbeat did not wait for the first session lock';
  end if;

  select result.accepted, result.active_milliseconds
  into v_accepted_a, v_milliseconds_a
  from public.dblink_get_result('time_heartbeat_a')
    as result(accepted boolean, active_milliseconds bigint);
  perform result.value from public.dblink_get_result('time_heartbeat_a') as result(value text);
  perform public.dblink_exec('time_heartbeat_a', 'commit');
  select result.accepted, result.active_milliseconds
  into v_accepted_b, v_milliseconds_b
  from public.dblink_get_result('time_heartbeat_b')
    as result(accepted boolean, active_milliseconds bigint);
  perform result.value from public.dblink_get_result('time_heartbeat_b') as result(value text);

  if (v_accepted_a::integer + v_accepted_b::integer) <> 1
    or greatest(v_milliseconds_a, v_milliseconds_b) < 1000
    or least(v_milliseconds_a, v_milliseconds_b) <> greatest(v_milliseconds_a, v_milliseconds_b) then
    raise exception 'Concurrent duplicate heartbeat was not idempotent';
  end if;
  perform public.dblink_disconnect('time_heartbeat_a');
  perform public.dblink_disconnect('time_heartbeat_b');
end;
$$;

do $$
declare
  v_connection text;
  v_session_id uuid;
  v_status text;
  v_waiting boolean := false;
begin
  v_connection := 'host=127.0.0.1 port=' || pg_catalog.current_setting('port')
    || ' dbname=' || pg_catalog.current_database() || ' user=' || current_user;
  select id into v_session_id from pg_temp.time_concurrency_session;
  perform public.dblink_connect('new_view', v_connection || ' application_name=catalyst_new_view');
  perform public.dblink_connect('old_pause', v_connection || ' application_name=catalyst_old_pause');
  perform public.dblink_exec('new_view', 'set role authenticated');
  perform public.dblink_exec('new_view',
    'set "request.jwt.claim.sub" = ''99999999-9999-4999-8999-999999999901''');
  perform public.dblink_exec('old_pause', 'set role authenticated');
  perform public.dblink_exec('old_pause',
    'set "request.jwt.claim.sub" = ''99999999-9999-4999-8999-999999999901''');
  perform public.dblink_exec('new_view', 'begin');
  perform result.value from public.dblink('new_view', pg_catalog.format(
    'select public.activate_practice_question(%L::uuid, %L::uuid, %L::uuid)',
    v_session_id, '99999999-9999-4999-8999-999999999902',
    '99999999-9999-4999-8999-999999999904'
  )) as result(value bigint);
  if public.dblink_send_query('old_pause', pg_catalog.format(
    'select status from public.pause_practice_question(%L::uuid, %L::uuid, 2)',
    v_session_id, '99999999-9999-4999-8999-999999999903'
  )) <> 1 then
    raise exception 'Could not start old-token pause';
  end if;
  for attempt in 1..100 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    select exists (
      select 1 from pg_catalog.pg_stat_activity
      where application_name = 'catalyst_old_pause' and wait_event_type = 'Lock'
    ) into v_waiting;
    exit when v_waiting;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if not v_waiting then
    raise exception 'Old pause did not wait for the new view lock';
  end if;
  perform public.dblink_exec('new_view', 'commit');
  select result.status into v_status
  from public.dblink_get_result('old_pause') as result(status text);
  perform result.value from public.dblink_get_result('old_pause') as result(value text);
  if v_status is distinct from 'TOKEN_MISMATCH' then
    raise exception 'Old pause did not reject the newer token: %', v_status;
  end if;
  perform public.dblink_disconnect('new_view');
  perform public.dblink_disconnect('old_pause');
end;
$$;

set role authenticated;
set "request.jwt.claim.sub" = '99999999-9999-4999-8999-999999999901';
select pg_temp.assert_time_test(
  (select accepted from public.heartbeat_practice_question(
    :'session_id'::uuid, '99999999-9999-4999-8999-999999999904', 1
  )),
  'newer view remains active after the competing old pause'
);
select accepted as stale_view_accepted
from public.heartbeat_practice_question(
  :'session_id'::uuid,
  '99999999-9999-4999-8999-999999999903',
  2
) \gset
select pg_temp.assert_time_test(
  not :'stale_view_accepted'::boolean,
  'a superseded browser tab cannot accrue time'
);
reset role;

delete from public.practice_sessions where id = :'session_id'::uuid;
delete from public.questions where id = '99999999-9999-4999-8999-999999999902';
delete from auth.users where id = '99999999-9999-4999-8999-999999999901';
select 'Real concurrent session and heartbeat requests serialized safely' as result;
