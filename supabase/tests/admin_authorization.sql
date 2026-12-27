\set ON_ERROR_STOP on
\ir test_database_guard.sql

-- Run only against an isolated database with migrations 0001-0004 and an auth stub.
begin;
create schema admin_test;
grant usage on schema admin_test to authenticated;

create function admin_test.assert_true(ok boolean, description text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Assertion failed: %', description; end if;
end;
$$;
create function admin_test.expect_error(command text, expected_state text)
returns void language plpgsql as $$
declare actual_state text;
begin
  begin execute command; exception when others then actual_state := sqlstate; end;
  if actual_state is distinct from expected_state then
    raise exception 'Expected SQLSTATE %, got % for %', expected_state, actual_state, command;
  end if;
end;
$$;
grant execute on all functions in schema admin_test to authenticated;

insert into auth.users(id, raw_user_meta_data) values
 ('11111111-1111-4111-8111-111111111111', '{}'),
 ('22222222-2222-4222-8222-222222222222', '{}');
update public.profiles set role = 'ADMIN' where id = '22222222-2222-4222-8222-222222222222';
insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
select v.id::uuid, t.section_id, t.id, v.title, 'Fixture question', 'TITA', 'EASY'
from (values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'arithmetic', 'Published'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'arithmetic', 'Draft'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'reading-comprehension', 'Archived'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', 'arrangements', 'Other draft')
) as v(id, topic_slug, title)
join public.topics as t on t.slug = v.topic_slug and t.parent_id is null;
insert into public.question_answers(question_id, correct_answer)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '10');
update public.questions set status = 'PUBLISHED' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
update public.questions set status = 'ARCHIVED' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';

set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","user_metadata":{"role":"ADMIN"}}';
select admin_test.assert_true((select role = 'STUDENT' from public.profiles where id = auth.uid()), 'student role from profile');
select admin_test.assert_true((select count(*) = 1 and bool_and(status = 'PUBLISHED') from public.questions), 'student sees only published questions');
select admin_test.assert_true((select count(*) = 0 from public.question_answers), 'student cannot read answer keys');
select admin_test.expect_error($q$update public.profiles set role = 'ADMIN' where id = auth.uid()$q$, '42501');
select admin_test.assert_true((select count(*) = 0 from public.questions where status in ('DRAFT', 'ARCHIVED')), 'metadata cannot grant access to unpublished questions');

set local "request.jwt.claim.sub" = '22222222-2222-4222-8222-222222222222';
set local "request.jwt.claims" = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
select admin_test.assert_true((select role = 'ADMIN' from public.profiles where id = auth.uid()), 'admin role from profile');
select admin_test.assert_true((select count(*) = 4 and count(*) filter (where status = 'PUBLISHED') = 1
 and count(*) filter (where status = 'DRAFT') = 2 and count(*) filter (where status = 'ARCHIVED') = 1
 from public.questions), 'admin counts all statuses');
select admin_test.assert_true((select count(*) = 2 from public.questions q join public.sections s on s.id = q.section_id where s.slug = 'qa'), 'QA count');
select admin_test.assert_true((select count(*) = 1 from public.questions q join public.sections s on s.id = q.section_id where s.slug = 'varc'), 'VARC count');
select admin_test.assert_true((select count(*) = 1 from public.questions q join public.sections s on s.id = q.section_id where s.slug = 'dilr'), 'DILR count');
rollback;
select 'Admin authorization assertions passed' as result;
