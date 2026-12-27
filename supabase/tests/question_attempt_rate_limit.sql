\set ON_ERROR_STOP on
\ir test_database_guard.sql

-- Run only against a fresh disposable database after migrations 0001-0008 and auth_stub.sql.
begin;
create schema rate_limit_test;
grant usage on schema rate_limit_test to authenticated;

create function rate_limit_test.assert_true(ok boolean, description text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then
    raise exception 'Assertion failed: %', description;
  end if;
end;
$$;

create function rate_limit_test.expect_error(command text, expected_state text)
returns void language plpgsql as $$
declare actual_state text;
begin
  begin
    execute command;
  exception when others then
    actual_state := sqlstate;
  end;
  if actual_state is distinct from expected_state then
    raise exception 'Expected SQLSTATE %, got % for %', expected_state, actual_state, command;
  end if;
end;
$$;

create function rate_limit_test.expect_rate_limit(command text)
returns void language plpgsql as $$
declare
  actual_state text;
  actual_message text;
begin
  begin
    execute command;
  exception when others then
    get stacked diagnostics
      actual_state = returned_sqlstate,
      actual_message = message_text;
  end;
  if actual_state is distinct from 'P0001'
    or actual_message is distinct from 'Practice attempt rate limit reached' then
    raise exception 'Expected P0001 rate-limit response, got % / %', actual_state, actual_message;
  end if;
end;
$$;

create function rate_limit_test.submit_n(p_count integer)
returns integer language plpgsql as $$
declare
  v_index integer;
begin
  for v_index in 1..p_count loop
    perform public.submit_question_attempt(
      'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
      pg_catalog.gen_random_uuid(),
      null,
      '10'
    );
  end loop;
  return p_count;
end;
$$;

create function rate_limit_test.age_my_attempts(p_age interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or p_age <= interval '0 seconds' then
    raise exception 'Invalid test fixture request' using errcode = '22023';
  end if;
  update public.question_attempts
  set submitted_at = pg_catalog.clock_timestamp() - p_age
  where student_id = auth.uid();
end;
$$;

revoke all on function rate_limit_test.assert_true(boolean, text) from public, anon, service_role;
revoke all on function rate_limit_test.expect_error(text, text) from public, anon, service_role;
revoke all on function rate_limit_test.expect_rate_limit(text) from public, anon, service_role;
revoke all on function rate_limit_test.submit_n(integer) from public, anon, service_role;
revoke all on function rate_limit_test.age_my_attempts(interval) from public, anon, service_role;
grant execute on all functions in schema rate_limit_test to authenticated;

insert into auth.users(id, raw_user_meta_data) values
 ('11111111-1111-4111-8111-111111111111', '{}'),
 ('22222222-2222-4222-8222-222222222222', '{}');
insert into public.questions(
  id, section_id, topic_id, title, question_text, question_type, difficulty
)
select 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', section.id, topic.id,
  'Rate limit test', 'Enter 10', 'TITA', 'EASY'
from public.sections as section
join public.topics as topic on topic.section_id = section.id
where section.slug = 'qa' and topic.slug = 'arithmetic' and topic.parent_id is null;
insert into public.question_answers(question_id, correct_answer, explanation)
values ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', '10', 'Rate test explanation');
update public.questions set status = 'PUBLISHED'
where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';

select rate_limit_test.assert_true(
  (select count(*) = 2
     and max(max_attempts) filter (where id = 'hourly') = 120
     and max(window_seconds) filter (where id = 'hourly') = 3600
     and max(max_attempts) filter (where id = 'daily') = 1000
     and max(window_seconds) filter (where id = 'daily') = 86400
   from catalyst_private.question_attempt_rate_limit_config),
  'defaults enforce 120 attempts per rolling hour and 1000 per rolling day'
);
select rate_limit_test.assert_true(
  (select pg_catalog.pg_get_userbyid(owner) = 'postgres'
     and prosecdef
     and 'search_path=""' = any(proconfig)
   from (
     select p.proowner as owner, p.prosecdef, p.proconfig
     from pg_catalog.pg_proc as p
     where p.oid = 'public.submit_question_attempt(uuid,uuid,uuid,text)'::regprocedure
   ) as function_info)
  and (select pg_catalog.pg_get_userbyid(c.relowner) = 'postgres'
       from pg_catalog.pg_class as c
       where c.oid = 'catalyst_private.question_attempt_rate_limit_config'::regclass),
  'submission function and private config have expected ownership and safe function search_path'
);

set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
select rate_limit_test.assert_true(
  (select count(*) = 0 from public.question_attempts),
  'new student starts with no attempts'
);
select public.submit_question_attempt(
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
  null,
  '10'
);
select rate_limit_test.assert_true(
  rate_limit_test.submit_n(119) = 119,
  'student can submit 120 new attempts in the rolling hour'
);
select rate_limit_test.assert_true(
  (select count(*) = 120 from public.question_attempts),
  'hourly cap records exactly 120 attempts'
);
select rate_limit_test.expect_rate_limit(
  $q$select * from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', null, '10')$q$
);
select rate_limit_test.assert_true(
  (select attempt_id = (
     select id from public.question_attempts
     where request_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'
   )
   from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', null, '10')),
  'matching idempotent retry succeeds at the hourly limit and returns its original attempt'
);
select rate_limit_test.expect_error(
  $q$select * from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', null, '11')$q$,
  '22023'
);
select rate_limit_test.expect_error(
  $q$select * from catalyst_private.question_attempt_rate_limit_config$q$,
  '42501'
);
select rate_limit_test.expect_error(
  $q$update catalyst_private.question_attempt_rate_limit_config
    set max_attempts = 1000 where id = 'hourly'$q$,
  '42501'
);

set local "request.jwt.claim.sub" = '22222222-2222-4222-8222-222222222222';
set local "request.jwt.claims" = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
select rate_limit_test.assert_true(
  (select is_correct from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', null, '10')),
  'a different student has an independent limit'
);
select rate_limit_test.assert_true(
  (select count(*) = 1 from public.question_attempts),
  'different student activity remains account-scoped'
);

set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
select rate_limit_test.age_my_attempts(interval '61 minutes');
select rate_limit_test.assert_true(
  (select is_correct from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4', null, '10')),
  'attempts older than the rolling hour no longer count toward the hourly limit'
);

do $$
declare
  v_attempt_count integer;
  v_batch_size integer;
begin
  loop
    select pg_catalog.count(*) into v_attempt_count
    from public.question_attempts;
    exit when v_attempt_count = 1000;

    perform rate_limit_test.age_my_attempts(interval '2 hours');
    v_batch_size := least(120, 1000 - v_attempt_count);
    perform rate_limit_test.submit_n(v_batch_size);
  end loop;
end;
$$;

select rate_limit_test.assert_true(
  (select count(*) = 1000 from public.question_attempts),
  'student can submit 1000 attempts in the rolling day while no more than 120 remain in any rolling hour'
);
select rate_limit_test.assert_true(
  (select attempt_id = (
     select id from public.question_attempts
     where request_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'
   )
   from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', null, '10')),
  'matching idempotent retry succeeds at the daily limit'
);
select rate_limit_test.expect_rate_limit(
  $q$select * from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5', null, '10')$q$
);
select rate_limit_test.age_my_attempts(interval '25 hours');
select rate_limit_test.assert_true(
  (select is_correct from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee6', null, '10')),
  'attempts older than the rolling day no longer count toward either limit'
);
reset role;
rollback;

select 'Question attempt rate-limit assertions passed' as result;
