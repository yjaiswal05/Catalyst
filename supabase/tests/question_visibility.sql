\set ON_ERROR_STOP on
\ir test_database_guard.sql

-- Run only against a fresh disposable database after migrations 0001-0008 and auth_stub.sql.
begin;
create schema visibility_test;
grant usage on schema visibility_test to authenticated;

create function visibility_test.assert_true(ok boolean, description text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then
    raise exception 'Assertion failed: %', description;
  end if;
end;
$$;

create function visibility_test.expect_error(command text, expected_state text)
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

create function visibility_test.assert_hidden(
  p_question_id uuid,
  p_option_question_id uuid,
  p_set_id uuid
)
returns void language plpgsql as $$
begin
  if exists (select 1 from public.questions where id = p_question_id) then
    raise exception 'Unavailable question remained visible';
  end if;
  if exists (select 1 from public.question_options where question_id = p_option_question_id) then
    raise exception 'Unavailable question options remained visible';
  end if;
  if exists (select 1 from public.question_sets where id = p_set_id) then
    raise exception 'Unavailable shared set remained visible';
  end if;
end;
$$;
grant execute on all functions in schema visibility_test to authenticated;

insert into auth.users(id, raw_user_meta_data) values
 ('11111111-1111-4111-8111-111111111111', '{}'),
 ('22222222-2222-4222-8222-222222222222', '{}'),
 ('33333333-3333-4333-8333-333333333333', '{}');
update public.profiles set role = 'ADMIN'
where id = '33333333-3333-4333-8333-333333333333';

insert into public.topics(id, section_id, parent_id, name, slug)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', section_id, id, 'Visibility grandchild', 'visibility-grandchild'
from public.topics where slug = 'percentages';
insert into public.topics(id, section_id, parent_id, name, slug)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', section_id, id, 'Visibility leaf', 'visibility-leaf'
from public.topics where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';

insert into public.question_sets(id, section_id, title, difficulty, dataset)
select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', id, 'Visibility test set', 'EASY',
  '{"columns":["Value"],"rows":[[1]]}'::jsonb
from public.sections where slug = 'qa';
insert into public.questions(
  id, section_id, topic_id, question_set_id, title, question_text, question_type, difficulty
)
select question.id::uuid, topic.section_id, topic.id, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  question.title, question.title, question.question_type, 'EASY'
from (values
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'Visibility MCQ', 'MCQ'),
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'Visibility TITA', 'TITA'),
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc3', 'Visibility draft', 'TITA')
) as question(id, title, question_type)
cross join public.topics as topic
where topic.id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';

insert into public.question_options(id, question_id, option_label, option_text, display_order) values
 ('dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'A', 'One', 1),
 ('dddddddd-dddd-4ddd-8ddd-ddddddddddd2', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'B', 'Two', 2),
 ('dddddddd-dddd-4ddd-8ddd-ddddddddddd3', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'C', 'Three', 3),
 ('dddddddd-dddd-4ddd-8ddd-ddddddddddd4', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'D', 'Four', 4);
insert into public.question_answers(question_id, correct_option_id, explanation)
values ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'MCQ explanation');
insert into public.question_answers(question_id, correct_answer, explanation)
values ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2', '10', 'TITA explanation');
update public.questions set status = 'PUBLISHED'
where id in (
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc2'
);

set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
select visibility_test.assert_true(
  (select count(*) = 2 from public.questions
   where id in ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2')),
  'student sees published questions on a fully active hierarchy'
);
select visibility_test.assert_true(
  (select count(*) = 4 from public.question_options
   where question_id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'),
  'student sees options on a fully active hierarchy'
);
select visibility_test.assert_true(
  (select count(*) = 1 from public.question_sets
   where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'),
  'student sees a set with an available published question'
);
select visibility_test.assert_true(
  (select count(*) = 0 from public.question_answers),
  'student cannot read answer keys'
);
select visibility_test.assert_true(
  has_function_privilege('authenticated', 'catalyst_private.is_question_available(uuid)', 'execute')
  and not has_function_privilege('anon', 'catalyst_private.is_question_available(uuid)', 'execute')
  and not has_function_privilege('service_role', 'catalyst_private.is_question_available(uuid)', 'execute')
  and not has_table_privilege('authenticated', 'catalyst_private.question_attempt_rate_limit_config', 'select'),
  'only authenticated has predicate execution; the throttle configuration remains private'
);
select visibility_test.assert_true(
  (select is_correct and not (to_jsonb(result) ?| array['correct_option_id', 'correct_answer'])
   from public.submit_question_attempt(
     'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
     'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
     null,
     '10'
   ) as result),
  'active question submission succeeds without returning answer-key fields'
);
insert into public.question_bookmarks(student_id, question_id)
values ('11111111-1111-4111-8111-111111111111', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1');

set local "request.jwt.claim.sub" = '22222222-2222-4222-8222-222222222222';
set local "request.jwt.claims" = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
select visibility_test.assert_true(
  (select count(*) = 0 from public.question_attempts)
  and (select count(*) = 0 from public.question_bookmarks)
  and (select count(*) = 0 from public.question_answers),
  'second student cannot read another account activity or answer keys'
);

set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
reset role;
update public.topics set is_active = false
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
set local role authenticated;
select visibility_test.assert_hidden(
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
);
select visibility_test.expect_error(
  $q$select * from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
    'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', null)$q$,
  'P0002'
);
select visibility_test.expect_error(
  $q$insert into public.question_bookmarks(student_id, question_id)
    values ('11111111-1111-4111-8111-111111111111', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2')$q$,
  '42501'
);
select visibility_test.assert_true(
  (select not question_visible and question_title is null
   from public.get_my_bookmarks()
   where question_id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1')
  and (select bool_and(not question_visible and question_title is null)
       from public.get_my_practice_history()),
  'inactive direct topic hides bookmarked and historical question titles'
);

reset role;
update public.topics set is_active = true
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
update public.topics set is_active = false
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
set local role authenticated;
select visibility_test.assert_hidden(
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
);
select visibility_test.expect_error(
  $q$select * from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3',
    null, '10')$q$,
  'P0002'
);

reset role;
update public.topics set is_active = true
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
update public.topics set is_active = false
where slug = 'arithmetic' and parent_id is null;
set local role authenticated;
select visibility_test.assert_hidden(
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
);
select visibility_test.expect_error(
  $q$select * from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4',
    null, '10')$q$,
  'P0002'
);

reset role;
update public.topics set is_active = true
where slug = 'arithmetic' and parent_id is null;
update public.sections set is_active = false where slug = 'qa';
set local role authenticated;
select visibility_test.assert_hidden(
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
);
select visibility_test.expect_error(
  $q$select * from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5',
    null, '10')$q$,
  'P0002'
);

reset role;
update public.sections set is_active = true where slug = 'qa';
alter table public.topics disable trigger topics_check_hierarchy;
update public.topics as root
set parent_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'
where root.slug = 'arithmetic' and root.parent_id is null;
set local role authenticated;
select visibility_test.assert_hidden(
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
);
select visibility_test.expect_error(
  $q$select * from public.submit_question_attempt(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee6',
    null, '10')$q$,
  'P0002'
);

reset role;
set local "request.jwt.claim.sub" = '33333333-3333-4333-8333-333333333333';
set local "request.jwt.claims" = '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}';
set local role authenticated;
select visibility_test.assert_true(
  (select count(*) = 3 from public.questions
   where id in ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
                'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
                'cccccccc-cccc-4ccc-8ccc-ccccccccccc3'))
  and (select count(*) = 4 from public.question_options
       where question_id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1')
  and (select count(*) = 2 from public.question_answers)
  and (select count(*) = 1 from public.question_sets
       where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'),
  'admin retains access to drafts, options, answers, and shared sets'
);
reset role;
rollback;

select 'Question visibility assertions passed' as result;
