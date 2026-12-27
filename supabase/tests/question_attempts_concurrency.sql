\set ON_ERROR_STOP on
\ir test_database_guard.sql

-- Run only against an isolated database with migrations 0001-0003 and an auth stub.
-- dblink uses local PostgreSQL connections and requires extension-creation privileges.
create extension if not exists dblink;

insert into auth.users (id, raw_user_meta_data)
values ('99999999-9999-4999-8999-999999999991', '{}');
insert into public.questions (id, section_id, topic_id, question_text, question_type, difficulty)
select '99999999-9999-4999-8999-999999999992', section_id, id, 'Concurrency test', 'TITA', 'EASY'
from public.topics where slug = 'arithmetic' and parent_id is null;
insert into public.question_answers (question_id, correct_answer, explanation)
values ('99999999-9999-4999-8999-999999999992', '10', 'Original explanation');
update public.questions set status = 'PUBLISHED'
where id = '99999999-9999-4999-8999-999999999992';

do $$
declare
  first_id uuid;
  retry_id uuid;
  waiting boolean;
  i integer;
begin
  perform public.dblink_connect('attempt_first',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_attempt_first');
  perform public.dblink_connect('attempt_gate',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_attempt_gate');
  perform public.dblink_connect('attempt_retry',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_attempt_retry');
  perform public.dblink_connect('attempt_archive',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_attempt_archive');
  perform public.dblink_exec('attempt_first', 'set role authenticated');
  perform public.dblink_exec('attempt_first', 'set "request.jwt.claim.sub" = ''99999999-9999-4999-8999-999999999991''');
  perform public.dblink_exec('attempt_retry', 'set role authenticated');
  perform public.dblink_exec('attempt_retry', 'set "request.jwt.claim.sub" = ''99999999-9999-4999-8999-999999999991''');

  perform public.dblink_exec('attempt_first', 'begin');
  select result.attempt_id into first_id from public.dblink('attempt_first',
    $q$select attempt_id from public.submit_question_attempt(
      '99999999-9999-4999-8999-999999999992', '99999999-9999-4999-8999-999999999993', null, '10')$q$
  ) as result(attempt_id uuid);

  perform public.dblink_exec('attempt_gate', 'begin');
  perform public.dblink_send_query('attempt_gate',
    $q$select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      '99999999-9999-4999-8999-999999999991:99999999-9999-4999-8999-999999999993', 0))$q$);
  waiting := false;
  for i in 1..100 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    select exists(select 1 from pg_catalog.pg_stat_activity
      where application_name = 'catalyst_attempt_gate' and wait_event_type = 'Lock' and wait_event = 'advisory')
      into waiting;
    exit when waiting;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if not waiting then raise exception 'Gate did not wait for the first submission'; end if;

  perform public.dblink_send_query('attempt_retry',
    $q$select attempt_id from public.submit_question_attempt(
      '99999999-9999-4999-8999-999999999992', '99999999-9999-4999-8999-999999999993', null, '10')$q$);
  waiting := false;
  for i in 1..100 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    select exists(select 1 from pg_catalog.pg_stat_activity
      where application_name = 'catalyst_attempt_retry' and wait_event_type = 'Lock' and wait_event = 'advisory')
      into waiting;
    exit when waiting;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if not waiting then raise exception 'Duplicate request did not wait for the first submission'; end if;

  perform public.dblink_exec('attempt_first', 'commit');
  perform result.value from public.dblink_get_result('attempt_gate') as result(value text);
  perform result.value from public.dblink_get_result('attempt_gate') as result(value text);
  perform public.dblink_exec('attempt_archive',
    $q$update public.questions set status = 'ARCHIVED' where id = '99999999-9999-4999-8999-999999999992'$q$);
  perform public.dblink_exec('attempt_gate', 'commit');
  select result.attempt_id into retry_id
  from public.dblink_get_result('attempt_retry') as result(attempt_id uuid);
  if first_id is null or retry_id is distinct from first_id then
    raise exception 'Concurrent retry did not return the original attempt';
  end if;
  if (select count(*) from public.question_attempts
      where student_id = '99999999-9999-4999-8999-999999999991'
        and request_id = '99999999-9999-4999-8999-999999999993') <> 1 then
    raise exception 'Concurrent retry created multiple attempts';
  end if;
  perform public.dblink_disconnect('attempt_first');
  perform public.dblink_disconnect('attempt_gate');
  perform public.dblink_disconnect('attempt_retry');
  perform public.dblink_disconnect('attempt_archive');
end;
$$;

delete from auth.users where id = '99999999-9999-4999-8999-999999999991';
delete from public.questions where id = '99999999-9999-4999-8999-999999999992';
select 'Concurrent duplicate after archival passed' as result;
