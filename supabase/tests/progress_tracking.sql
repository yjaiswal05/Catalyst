\set ON_ERROR_STOP on
\ir test_database_guard.sql

-- Run only against an isolated database with migrations 0001-0004 and an auth stub.
begin;
create schema progress_test;
grant usage on schema progress_test to authenticated;
create function progress_test.assert_true(ok boolean, description text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Assertion failed: %', description; end if;
end;
$$;
create function progress_test.expect_error(command text, expected_state text)
returns void language plpgsql as $$
declare actual_state text;
begin
  begin execute command; exception when others then actual_state := sqlstate; end;
  if actual_state is distinct from expected_state then
    raise exception 'Expected SQLSTATE %, got % for %', expected_state, actual_state, command;
  end if;
end;
$$;
grant execute on all functions in schema progress_test to authenticated;

insert into auth.users(id, raw_user_meta_data) values
 ('11111111-1111-4111-8111-111111111111', '{}'),
 ('22222222-2222-4222-8222-222222222222', '{}');
insert into public.topics(id, section_id, parent_id, name, slug)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', section_id, id, 'Test child', 'test-child'
from public.topics where slug = 'arithmetic' and parent_id is null;
insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
select v.id::uuid, t.section_id, t.id, v.title, 'Fixture question', 'TITA', 'EASY'
from (values
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'arithmetic', 'Root question'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'test-child', 'Child question'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', 'reading-comprehension', 'VARC question'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5', 'test-child', 'Second child question')
) as v(id, topic_slug, title)
join public.topics as t on t.slug = v.topic_slug;
insert into public.question_answers(question_id, correct_answer, explanation, solution_steps)
select id, '10', 'Snapshot explanation', '["Snapshot step"]'::jsonb
from public.questions where id in ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5');
update public.questions set status = 'PUBLISHED'
where id in ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5');
insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4', section_id, id, 'Draft question', 'Draft', 'TITA', 'EASY'
from public.topics where slug = 'arithmetic' and parent_id is null;
select progress_test.expect_error($q$update public.topics set parent_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
 where slug = 'arithmetic' and parent_id is null$q$, '23514');
select progress_test.expect_error($q$insert into public.topics(section_id, parent_id, name, slug)
 select s.id, t.id, 'Invalid parent', 'invalid-parent' from public.sections s
 cross join public.topics t where s.slug = 'varc' and t.slug = 'arithmetic' and t.parent_id is null$q$, '23514');

select progress_test.assert_true(not has_table_privilege('anon', 'public.question_bookmarks', 'select'), 'anonymous cannot read bookmarks');
select progress_test.assert_true(not has_table_privilege('authenticated', 'public.question_bookmarks', 'update'), 'bookmark updates not permitted');
select progress_test.assert_true(not has_table_privilege('authenticated', 'public.question_bookmarks', 'insert')
 and has_column_privilege('authenticated', 'public.question_bookmarks', 'student_id', 'insert')
 and has_column_privilege('authenticated', 'public.question_bookmarks', 'question_id', 'insert')
 and not has_column_privilege('authenticated', 'public.question_bookmarks', 'id', 'insert')
 and not has_column_privilege('authenticated', 'public.question_bookmarks', 'created_at', 'insert'), 'bookmark insert is column limited');
select progress_test.assert_true(has_schema_privilege('authenticated', 'catalyst_private', 'usage')
 and has_function_privilege('authenticated', 'catalyst_private.is_question_available(uuid)', 'execute')
 and not has_function_privilege('anon', 'catalyst_private.is_question_available(uuid)', 'execute')
 and not has_function_privilege('service_role', 'catalyst_private.is_question_available(uuid)', 'execute')
 and not has_function_privilege('authenticated', 'catalyst_private.check_topic_hierarchy()', 'execute'), 'helper access is limited');
select progress_test.assert_true((select count(*) = 3 and bool_and(
 has_function_privilege('authenticated', p.oid, 'execute')
 and not has_function_privilege('anon', p.oid, 'execute')
 and not has_function_privilege('service_role', p.oid, 'execute')
 and not exists (select 1 from aclexplode(p.proacl) as acl where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'))
 from pg_proc as p where p.oid in (
 'public.get_my_progress()'::regprocedure,
 'public.get_my_practice_history(uuid,uuid,boolean,timestamptz,uuid)'::regprocedure,
 'public.get_my_bookmarks(timestamptz,uuid)'::regprocedure)), 'RPC execution grants');
select progress_test.assert_true((select count(*) = 4 and bool_and(p.prosecdef and (r.rolsuper or r.rolbypassrls))
 from pg_proc as p join pg_roles as r on r.oid = p.proowner
 where p.oid in ('public.get_my_progress()'::regprocedure,
 'public.get_my_practice_history(uuid,uuid,boolean,timestamptz,uuid)'::regprocedure,
 'public.get_my_bookmarks(timestamptz,uuid)'::regprocedure,
 'catalyst_private.is_question_available(uuid)'::regprocedure)), 'isolated function owner is privileged');
set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
select progress_test.assert_true((public.get_my_progress()->>'total_attempts')::int = 0, 'zero attempts');
select progress_test.assert_true(jsonb_array_length(public.get_my_progress()->'sections') = 3, 'all sections returned');
select progress_test.assert_true(jsonb_array_length(public.get_my_progress()->'topics') = 0, 'empty topic list');
select progress_test.assert_true((select count(*) = 0 from public.get_my_practice_history()), 'empty history');
insert into public.question_bookmarks(student_id, question_id)
values ('11111111-1111-4111-8111-111111111111', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1');
select progress_test.assert_true((select id is not null and created_at = transaction_timestamp()
 from public.question_bookmarks where question_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'), 'bookmark defaults generated');
select progress_test.expect_error($q$insert into public.question_bookmarks(id,student_id,question_id)
 values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2')$q$, '42501');
select progress_test.expect_error($q$insert into public.question_bookmarks(student_id,question_id,created_at)
 values ('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2','2000-01-01T00:00:00Z')$q$, '42501');
select progress_test.expect_error($q$insert into public.question_bookmarks(student_id,question_id)
 values ('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4')$q$, '42501');
select progress_test.expect_error($q$insert into public.question_bookmarks(student_id,question_id)
 values ('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')$q$, '23505');
select progress_test.expect_error($q$insert into public.question_bookmarks(student_id,question_id)
 values ('22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2')$q$, '42501');
select * from public.submit_question_attempt('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', gen_random_uuid(), null, '10');
select * from public.submit_question_attempt('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', gen_random_uuid(), null, '2');
select * from public.submit_question_attempt('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', gen_random_uuid(), null, '10');
select * from public.submit_question_attempt('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', gen_random_uuid(), null, '10');
select progress_test.assert_true((public.get_my_progress()->>'total_attempts')::int = 4
 and (public.get_my_progress()->>'correct_attempts')::int = 3
 and (public.get_my_progress()->>'unique_questions')::int = 3
 and (public.get_my_progress()->>'sections_practiced')::int = 2, 'counts and duplicate question');
select progress_test.assert_true((select (x->>'attempts')::int = 2 and (x->>'correct')::int = 1
 from jsonb_array_elements(public.get_my_progress()->'topics') x where x->>'name' = 'Arithmetic'), 'parent direct attempts');
select progress_test.assert_true((select (x->>'attempts')::int = 1 and x->>'parent_name' = 'Arithmetic'
 from jsonb_array_elements(public.get_my_progress()->'topics') x where x->>'name' = 'Test child'), 'child separately grouped');
select progress_test.assert_true((select (x->>'attempts')::int = 3
 from jsonb_array_elements(public.get_my_progress()->'sections') x where x->>'slug' = 'qa'), 'section grouping');
select progress_test.assert_true((select count(*) = 1 from public.get_my_practice_history(null, null, false)), 'correctness filter');
select progress_test.assert_true((select count(*) = 1 from public.get_my_practice_history(null, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1')), 'topic filter');
select progress_test.assert_true((select count(*) = 3 from public.get_my_practice_history(
 (select id from public.sections where slug = 'qa'))), 'section filter');
select progress_test.assert_true((select bool_and(not (to_jsonb(h) ?| array['correct_answer','correct_option_id','question_answers']))
 from public.get_my_practice_history() h), 'history excludes answer keys');
select progress_test.assert_true(position('"correct_answer"' in public.get_my_progress()::text) = 0
 and position('"correct_option_id"' in public.get_my_progress()::text) = 0
 and position('"question_answers"' in public.get_my_progress()::text) = 0, 'progress excludes answer keys');
select r.* from generate_series(1, 21) as g
cross join lateral public.submit_question_attempt('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', md5(g::text)::uuid, null, '10') as r;
reset role;
update public.question_attempts
set submitted_at = statement_timestamp()
where request_id in (select md5(g::text)::uuid from generate_series(1, 21) as g);
set local role authenticated;
select progress_test.assert_true((select count(*) = 21 from public.get_my_practice_history()), 'history page lookahead');
select progress_test.assert_true((select count(distinct submitted_at) = 1 from public.get_my_practice_history()), 'history pagination uses identical timestamps');
select progress_test.assert_true((select count(*) = 5 from public.get_my_practice_history(null, null, null,
 (select submitted_at from public.get_my_practice_history() offset 19 limit 1),
 (select attempt_id from public.get_my_practice_history() offset 19 limit 1))), 'history keyset pagination');
select progress_test.assert_true((with first_page as (
 select * from public.get_my_practice_history() order by submitted_at desc, attempt_id desc limit 20
), boundary as (
 select submitted_at, attempt_id from first_page order by submitted_at, attempt_id limit 1
)
select count(*) = 0 from first_page f, boundary b,
 lateral public.get_my_practice_history(null, null, null, b.submitted_at, b.attempt_id) next_page
 where f.attempt_id = next_page.attempt_id), 'history pages do not overlap');

set local "request.jwt.claim.sub" = '22222222-2222-4222-8222-222222222222';
select progress_test.assert_true((public.get_my_progress()->>'total_attempts')::int = 0, 'other student progress isolated');
select progress_test.assert_true((select count(*) = 0 from public.get_my_practice_history()), 'other student history isolated');
select progress_test.assert_true((select count(*) = 0 from public.question_bookmarks), 'other student bookmarks isolated');
select progress_test.assert_true((select count(*) = 0 from public.get_my_bookmarks()), 'other student bookmark listing isolated');
select * from public.submit_question_attempt('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', gen_random_uuid(), null, '10');
select progress_test.assert_true((public.get_my_progress()->>'total_attempts')::int = 1
 and (select count(*) = 1 and bool_and(question_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3')
 from public.get_my_practice_history()), 'other student sees only own nonempty history and progress');
delete from public.question_bookmarks where question_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
select progress_test.assert_true((select count(*) = 1 from public.question_bookmarks), 'other student cannot delete bookmark');
select progress_test.assert_true((public.get_my_progress()->>'total_attempts')::int = 25, 'other student attempt excluded from progress');
reset role;
update public.questions
set section_id = t.section_id, topic_id = t.id
from public.topics as t
where public.questions.id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3'
 and t.slug = 'arithmetic' and t.parent_id is null;
set local role authenticated;
select progress_test.assert_true((select (x->>'attempts')::int = 25
 from jsonb_array_elements(public.get_my_progress()->'sections') x where x->>'slug' = 'qa'),
 'progress uses current question classification');
reset role;
update public.questions set status = 'ARCHIVED' where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
set local role authenticated;
select progress_test.assert_true((select not question_visible and question_title is null from public.get_my_bookmarks()), 'archived bookmark unavailable');
select progress_test.assert_true((select count(*) = 2 and bool_and(not question_visible and question_title is null and explanation = 'Snapshot explanation')
 from public.get_my_practice_history(null, (select id from public.topics where slug = 'arithmetic'))
 where question_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'), 'archived history keeps snapshots');
delete from public.question_bookmarks where question_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
select progress_test.assert_true((select count(*) = 0 from public.question_bookmarks), 'bookmark removal');
select progress_test.expect_error($q$insert into public.question_bookmarks(student_id,question_id)
 values ('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')$q$, '42501');
insert into public.question_bookmarks(student_id, question_id)
values ('11111111-1111-4111-8111-111111111111', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2');
reset role;
update public.topics set is_active = false where slug = 'arithmetic';
set local role authenticated;
select progress_test.expect_error($q$insert into public.question_bookmarks(student_id,question_id)
 values ('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5')$q$, '42501');
select progress_test.assert_true((select not question_visible and question_title is null
 from public.get_my_bookmarks() where question_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'), 'inactive ancestor hides bookmarked title');
select progress_test.assert_true((select bool_and(not question_visible and question_title is null)
 from public.get_my_practice_history() where question_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'), 'inactive ancestor hides title');
reset role;
update public.topics set is_active = true where slug = 'arithmetic';
update public.topics set is_active = false where slug = 'test-child';
set local role authenticated;
select progress_test.expect_error($q$insert into public.question_bookmarks(student_id,question_id)
 values ('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5')$q$, '42501');
reset role;
update public.topics set is_active = true where slug = 'test-child';
update public.sections set is_active = false where slug = 'qa';
set local role authenticated;
select progress_test.expect_error($q$insert into public.question_bookmarks(student_id,question_id)
 values ('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5')$q$, '42501');
select progress_test.assert_true((select not question_visible and question_title is null
 from public.get_my_bookmarks() where question_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'), 'inactive section hides bookmarked title');
delete from public.question_bookmarks where question_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
reset role;
update public.sections set is_active = true where slug = 'qa';

insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
select md5('bookmark-pagination-' || g::text)::uuid, t.section_id, t.id, 'Pagination question', 'Fixture', 'TITA', 'EASY'
from generate_series(1, 25) as g
cross join public.topics as t where t.slug = 'arithmetic' and t.parent_id is null;
insert into public.question_answers(question_id, correct_answer)
select md5('bookmark-pagination-' || g::text)::uuid, '10' from generate_series(1, 25) as g;
update public.questions set status = 'PUBLISHED'
where id in (select md5('bookmark-pagination-' || g::text)::uuid from generate_series(1, 25) as g);
set local role authenticated;
insert into public.question_bookmarks(student_id, question_id)
select '11111111-1111-4111-8111-111111111111', md5('bookmark-pagination-' || g::text)::uuid
from generate_series(1, 25) as g;
select progress_test.assert_true((select count(*) = 21 and count(distinct created_at) = 1
 from public.get_my_bookmarks()), 'bookmark page lookahead with identical timestamps');
select progress_test.assert_true((select count(*) = 5 from public.get_my_bookmarks(
 (select created_at from public.get_my_bookmarks() offset 19 limit 1),
 (select bookmark_id from public.get_my_bookmarks() offset 19 limit 1))), 'bookmark keyset pagination');
select progress_test.assert_true((with first_page as (
 select * from public.get_my_bookmarks() order by created_at desc, bookmark_id desc limit 20
), boundary as (
 select created_at, bookmark_id from first_page order by created_at, bookmark_id limit 1
)
select count(*) = 0 from first_page f, boundary b,
 lateral public.get_my_bookmarks(b.created_at, b.bookmark_id) next_page
 where f.bookmark_id = next_page.bookmark_id), 'bookmark pages do not overlap');
select progress_test.assert_true((select bool_and(not (to_jsonb(b) ?| array['correct_answer','correct_option_id','question_answers']))
 from public.get_my_bookmarks() as b), 'bookmark responses exclude answer keys');
rollback;
select 'Progress tracking assertions passed' as result;
