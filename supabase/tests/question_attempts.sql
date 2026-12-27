\set ON_ERROR_STOP on
\ir test_database_guard.sql

-- Run against an isolated database with migrations 0001-0003 and an auth stub.
begin;
create schema attempt_test;
grant usage on schema attempt_test to authenticated;

create function attempt_test.assert_true(ok boolean, description text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Assertion failed: %', description; end if;
end;
$$;

create function attempt_test.expect_error(command text, expected_state text, expected_message text default null)
returns void language plpgsql as $$
declare actual_state text; actual_message text;
begin
  begin
    execute command;
  exception when others then
    actual_state := sqlstate;
    actual_message := sqlerrm;
  end;
  if actual_state is distinct from expected_state
    or (expected_message is not null and actual_message is distinct from expected_message) then
    raise exception 'Expected SQLSTATE % and message %, got % and % for %',
      expected_state, expected_message, actual_state, actual_message, command;
  end if;
end;
$$;
grant execute on all functions in schema attempt_test to authenticated;

insert into auth.users (id, raw_user_meta_data) values
 ('11111111-1111-4111-8111-111111111111', '{}'),
 ('22222222-2222-4222-8222-222222222222', '{}'),
 ('33333333-3333-4333-8333-333333333333', '{}');
update public.profiles set role = 'ADMIN' where id = '33333333-3333-4333-8333-333333333333';

insert into public.questions (id, section_id, topic_id, question_text, question_type, difficulty)
select q.id::uuid, t.section_id, t.id, q.question_text, q.question_type, 'EASY'
from (values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'MCQ', 'MCQ'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'TITA', 'TITA'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'Draft', 'TITA'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', 'Archived', 'TITA'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 'Other MCQ', 'MCQ')
) as q(id, question_text, question_type)
cross join public.topics as t where t.slug = 'arithmetic' and t.parent_id is null;
insert into public.question_options (id, question_id, option_label, option_text) values
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'A', 'One'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'B', 'Two'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'C', 'Three'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'D', 'Four'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 'A', 'Other');
insert into public.question_answers (question_id, correct_option_id, explanation, solution_steps) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'MCQ explanation', '["Step one"]');
insert into public.question_answers (question_id, correct_answer, explanation) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', '10.0', 'TITA explanation');
update public.questions set status = 'PUBLISHED'
where id in ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2');
update public.questions set status = 'ARCHIVED' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';

select attempt_test.assert_true(not has_function_privilege('anon', 'public.submit_question_attempt(uuid,uuid,uuid,text)', 'execute'), 'anonymous cannot execute RPC');
select attempt_test.assert_true(not has_function_privilege('service_role', 'public.submit_question_attempt(uuid,uuid,uuid,text)', 'execute'), 'RPC is not granted to service role');
select attempt_test.assert_true(not has_table_privilege('authenticated', 'public.question_attempts', 'insert'), 'authenticated has no direct insert');
select attempt_test.assert_true(not has_table_privilege('authenticated', 'public.question_attempts', 'update'), 'authenticated has no direct update');
select attempt_test.assert_true(not has_table_privilege('authenticated', 'public.question_attempts', 'delete'), 'authenticated has no direct delete');
select attempt_test.assert_true(not exists (
  select required.table_name, required.column_name from (values
    ('questions', 'question_type'), ('sections', 'is_active'), ('topics', 'is_active'),
    ('topics', 'parent_id'), ('question_options', 'option_label'), ('question_options', 'option_text'),
    ('question_answers', 'correct_option_id'), ('question_answers', 'correct_answer'),
    ('question_answers', 'explanation'), ('question_answers', 'solution_steps')
  ) as required(table_name, column_name)
  except
  select c.table_name::text, c.column_name::text from information_schema.columns as c
  where c.table_schema = 'public'
), 'question bank column names match migration 0002');

set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
select attempt_test.assert_true((select count(*) = 0 from public.question_answers), 'student cannot read answer keys');
select attempt_test.assert_true((select is_correct and explanation = 'MCQ explanation' and solution_steps = '["Step one"]'::jsonb
 from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', null)), 'correct MCQ');
select attempt_test.assert_true((select not is_correct
 from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', null)), 'incorrect MCQ');
select attempt_test.assert_true((select is_correct and submitted_answer = '+010.00'
 from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3', null, '  +010.00  ')), 'equivalent TITA after trimming');
select attempt_test.assert_true((select not is_correct
 from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc4', null, '10.00001')), 'incorrect TITA without tolerance');
select attempt_test.assert_true((select count(*) = 4 from public.question_attempts), 'multiple owned attempts');
select attempt_test.assert_true((select bool_and(student_id = '11111111-1111-4111-8111-111111111111') from public.question_attempts), 'RPC uses authenticated identity');
select attempt_test.assert_true((select not (to_jsonb(r) ?| array['correct_option_id','correct_option_label','correct_answer'])
 from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', null) as r), 'RPC never returns answer-key fields');
select attempt_test.assert_true((select count(*) = 4 from public.question_attempts), 'duplicate request is idempotent');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','cccccccc-cccc-4ccc-8ccc-ccccccccccc1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',null)$q$, '22023');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','cccccccc-cccc-4ccc-8ccc-ccccccccccc1',null,'10')$q$, '22023');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','dddddddd-dddd-4ddd-8ddd-ddddddddddd1',null,null)$q$, '22023');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','dddddddd-dddd-4ddd-8ddd-ddddddddddd2','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5',null)$q$, '22023');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','dddddddd-dddd-4ddd-8ddd-ddddddddddd3','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','1')$q$, '22023');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','dddddddd-dddd-4ddd-8ddd-ddddddddddd4','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',null)$q$, '22023');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','dddddddd-dddd-4ddd-8ddd-ddddddddddd5',null,'   ')$q$, '22023');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','dddddddd-dddd-4ddd-8ddd-ddddddddddd6',null,'1e1')$q$, '22023');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','dddddddd-dddd-4ddd-8ddd-ddddddddddd7',null,repeat('1',129))$q$, '22023');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','dddddddd-dddd-4ddd-8ddd-ddddddddddd8',null,'1')$q$, 'P0002');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4','dddddddd-dddd-4ddd-8ddd-ddddddddddd9',null,'1')$q$, 'P0002');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('ffffffff-ffff-4fff-8fff-ffffffffffff','dddddddd-dddd-4ddd-8ddd-ddddddddddda',null,'1')$q$, 'P0002');
select attempt_test.expect_error($q$insert into public.question_attempts(student_id,question_id,is_correct,request_id,submitted_answer) values ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',true,gen_random_uuid(),'10')$q$, '42501');
select attempt_test.expect_error($q$update public.question_attempts set is_correct=true$q$, '42501');
select attempt_test.expect_error($q$delete from public.question_attempts$q$, '42501');

set local "request.jwt.claim.sub" = '22222222-2222-4222-8222-222222222222';
set local "request.jwt.claims" = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
select attempt_test.assert_true((select count(*) = 0 from public.question_attempts), 'other student cannot see attempts');
select attempt_test.assert_true((select is_correct from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','cccccccc-cccc-4ccc-8ccc-ccccccccccc3',null,'10')), 'request keys are scoped to student');
select attempt_test.assert_true((select count(*) = 1 from public.question_attempts), 'other student sees only own attempt');
set local "request.jwt.claim.sub" = '';
set local "request.jwt.claims" = '{}';
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',null,'10')$q$, '28000');
reset role;

update public.question_answers set explanation = 'Changed explanation', correct_option_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'
where question_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
select attempt_test.assert_true((select is_correct and explanation = 'MCQ explanation'
 from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','cccccccc-cccc-4ccc-8ccc-ccccccccccc1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',null)), 'retry returns original result after answer change');
reset role;

update public.questions set status = 'ARCHIVED' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
set local role authenticated;
select attempt_test.assert_true((select r.attempt_id = a.id and r.is_correct and r.explanation = 'MCQ explanation'
 from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','cccccccc-cccc-4ccc-8ccc-ccccccccccc1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',null) as r
 join public.question_attempts as a on a.request_id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'), 'identical retry survives archival');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','cccccccc-cccc-4ccc-8ccc-ccccccccccc1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',null)$q$, '22023');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',null)$q$, 'P0002');
reset role;
update public.questions set status = 'PUBLISHED' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';

insert into public.topics (id, section_id, parent_id, name, slug)
select 'ffffffff-ffff-4fff-8fff-fffffffffff1', section_id, id, 'Test grandchild', 'test-grandchild'
from public.topics where slug = 'percentages';
update public.questions set topic_id = 'ffffffff-ffff-4fff-8fff-fffffffffff1'
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';

update public.topics set is_active = false where slug = 'arithmetic' and parent_id is null;
set local role authenticated;
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',null,'10')$q$, 'P0002', 'Question unavailable');
select attempt_test.assert_true((select is_correct from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','cccccccc-cccc-4ccc-8ccc-ccccccccccc3',null,' +010.00 ')), 'identical normalized retry survives inactive ancestor');
reset role;
update public.topics set is_active = true where slug = 'arithmetic' and parent_id is null;
update public.topics set is_active = false where slug = 'percentages';
set local role authenticated;
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee6',null,'10')$q$, 'P0002');
reset role;
update public.topics set is_active = true where slug = 'percentages';
update public.topics set is_active = false where id = 'ffffffff-ffff-4fff-8fff-fffffffffff1';
set local role authenticated;
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeea',null,'10')$q$, 'P0002');
reset role;
update public.topics set is_active = true where id = 'ffffffff-ffff-4fff-8fff-fffffffffff1';
update public.sections set is_active = false where slug = 'qa';
set local role authenticated;
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3',null,'10')$q$, 'P0002');
select attempt_test.assert_true((select is_correct from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','cccccccc-cccc-4ccc-8ccc-ccccccccccc3',null,'+010.00')), 'identical retry survives inactive section');
reset role;
update public.sections set is_active = true where slug = 'qa';

-- Simulate legacy/corrupt answer data only inside this rolled-back test transaction.
set constraints all immediate;
alter table public.question_answers drop constraint question_answers_format_check;
update public.question_answers set correct_answer = 'not a number'
where question_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
set local role authenticated;
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee7',null,'10')$q$, 'P0002', 'Question unavailable');
reset role;
update public.question_answers set correct_answer = '1e1'
where question_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
set local role authenticated;
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee8',null,'10')$q$, 'P0002', 'Question unavailable');
reset role;
update public.question_answers set correct_answer = repeat('9', 131073)
where question_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
set local role authenticated;
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee9',null,'10')$q$, 'P0002', 'Question unavailable');
reset role;
update public.question_answers set correct_answer = '10.0'
where question_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';

set local role authenticated;
set local "request.jwt.claim.sub" = '33333333-3333-4333-8333-333333333333';
set local "request.jwt.claims" = '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}';
select attempt_test.assert_true((select count(*) = 2 from public.question_answers), 'existing admin answer policy retained');
select attempt_test.assert_true((select count(*) = 0 from public.question_attempts), 'admin cannot bypass own-attempt policy');
select attempt_test.expect_error($q$select * from public.submit_question_attempt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4',null,'10')$q$, 'P0002');
reset role;
rollback;
