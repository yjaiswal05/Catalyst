\set ON_ERROR_STOP on
\ir test_database_guard.sql

-- Run only against the fresh local disposable PostgreSQL cluster; dblink sessions
-- connect back to that cluster and must never be pointed at Supabase or production.
create extension if not exists dblink;
begin;
create schema rate_limit_concurrency_test;
insert into auth.users(id, raw_user_meta_data) values
 ('11111111-1111-4111-8111-111111111111', '{}'),
 ('22222222-2222-4222-8222-222222222222', '{}');
insert into public.questions(
  id, section_id, topic_id, title, question_text, question_type, difficulty
)
select 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', section.id, topic.id,
  'Concurrent rate test', 'Enter 10', 'TITA', 'EASY'
from public.sections as section
join public.topics as topic on topic.section_id = section.id
where section.slug = 'qa' and topic.slug = 'arithmetic' and topic.parent_id is null;
insert into public.question_answers(question_id, correct_answer, explanation)
values ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', '10', 'Concurrency explanation');
update public.questions set status = 'PUBLISHED'
where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';

create function rate_limit_concurrency_test.try_submission(p_request_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
begin
  perform public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', p_request_id, null, '10'
  );
  return 'accepted';
exception when sqlstate 'P0001' then
  return 'rate_limited';
end;
$$;

create function rate_limit_concurrency_test.run_case(
  p_student_id uuid,
  p_first_request_id uuid,
  p_second_request_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  first_result text;
  second_result text;
  deadline timestamptz;
  claims text := '{"sub":"' || p_student_id::text || '","role":"authenticated"}';
begin
  perform public.dblink_connect(
    'rate_first',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port')
      || ' dbname=' || pg_catalog.current_database()
      || ' user=postgres application_name=catalyst_rate_first'
  );
  perform public.dblink_connect(
    'rate_second',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port')
      || ' dbname=' || pg_catalog.current_database()
      || ' user=postgres application_name=catalyst_rate_second'
  );
  perform result.role_setting
  from public.dblink('rate_first',
    pg_catalog.format(
      'select set_config(''role'', ''authenticated'', false) as role_setting,
        set_config(''request.jwt.claim.sub'', %L, false) as subject,
        set_config(''request.jwt.claims'', %L, false) as claims',
      p_student_id::text,
      claims
    )
  ) as result(role_setting text, subject text, claims text);
  perform result.role_setting
  from public.dblink('rate_second',
    pg_catalog.format(
      'select set_config(''role'', ''authenticated'', false) as role_setting,
        set_config(''request.jwt.claim.sub'', %L, false) as subject,
        set_config(''request.jwt.claims'', %L, false) as claims',
      p_student_id::text,
      claims
    )
  ) as result(role_setting text, subject text, claims text);

  perform public.dblink_exec('rate_first', 'begin');
  select result.outcome into first_result
  from public.dblink('rate_first',
    pg_catalog.format(
      'select rate_limit_concurrency_test.try_submission(%L::uuid)',
      p_first_request_id::text
    )
  ) as result(outcome text);
  if first_result <> 'accepted' then
    raise exception 'First concurrent submission was not accepted: %', first_result;
  end if;

  perform public.dblink_send_query(
    'rate_second',
    pg_catalog.format(
      'select rate_limit_concurrency_test.try_submission(%L::uuid)',
      p_second_request_id::text
    )
  );
  deadline := pg_catalog.clock_timestamp() + interval '10 seconds';
  loop
    exit when exists (
      select 1
      from pg_catalog.pg_stat_activity
      where application_name = 'catalyst_rate_second'
        and wait_event_type = 'Lock'
        and wait_event = 'advisory'
    );
    if pg_catalog.clock_timestamp() >= deadline then
      raise exception 'Second session did not block on the per-student advisory lock';
    end if;
    perform pg_catalog.pg_sleep(0.05);
  end loop;

  perform public.dblink_exec('rate_first', 'commit');
  select result.outcome into second_result
  from public.dblink_get_result('rate_second') as result(outcome text);
  perform result.outcome
  from public.dblink_get_result('rate_second') as result(outcome text);
  if second_result <> 'rate_limited' then
    raise exception 'Concurrent submission bypassed the configured limit: %', second_result;
  end if;

  perform public.dblink_disconnect('rate_first');
  perform public.dblink_disconnect('rate_second');
end;
$$;
revoke all on function rate_limit_concurrency_test.try_submission(uuid)
  from public, anon, authenticated, service_role;
revoke all on function rate_limit_concurrency_test.run_case(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant usage on schema rate_limit_concurrency_test to authenticated;
grant execute on function rate_limit_concurrency_test.try_submission(uuid) to authenticated;
commit;

update catalyst_private.question_attempt_rate_limit_config
set max_attempts = case id when 'hourly' then 1 else 1000 end;
select rate_limit_concurrency_test.run_case(
  '11111111-1111-4111-8111-111111111111',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'
);
do $$
begin
  if (select count(*) from public.question_attempts
      where student_id = '11111111-1111-4111-8111-111111111111') <> 1 then
    raise exception 'Concurrent submissions exceeded the hourly limit';
  end if;
end;
$$;

update public.question_attempts
set submitted_at = pg_catalog.clock_timestamp() - interval '2 hours'
where student_id = '11111111-1111-4111-8111-111111111111';
update catalyst_private.question_attempt_rate_limit_config
set max_attempts = case id when 'hourly' then 120 else 1 end;
select rate_limit_concurrency_test.run_case(
  '22222222-2222-4222-8222-222222222222',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4'
);
do $$
begin
  if (select count(*) from public.question_attempts
      where student_id = '22222222-2222-4222-8222-222222222222') <> 1 then
    raise exception 'Concurrent submissions exceeded the daily limit';
  end if;
end;
$$;

drop schema rate_limit_concurrency_test cascade;
delete from auth.users
where id in (
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222'
);
delete from public.questions where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
