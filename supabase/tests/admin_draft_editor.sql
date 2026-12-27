\set ON_ERROR_STOP on
\ir test_database_guard.sql

-- Run only against an isolated database after migrations 0001-0005 and auth_stub.sql.
begin;
create schema admin_editor_test;
grant usage on schema admin_editor_test to authenticated;

create function admin_editor_test.assert_true(ok boolean, description text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Assertion failed: %', description; end if;
end;
$$;
create function admin_editor_test.expect_error(command text, expected_state text)
returns void language plpgsql as $$
declare actual_state text;
begin
  begin execute command; exception when others then actual_state := sqlstate; end;
  if actual_state is distinct from expected_state then
    raise exception 'Expected SQLSTATE %, got % for %', expected_state, actual_state, command;
  end if;
end;
$$;
grant execute on all functions in schema admin_editor_test to authenticated;

insert into auth.users(id, raw_user_meta_data) values
  ('11111111-1111-4111-8111-111111111111', '{}'),
  ('22222222-2222-4222-8222-222222222222', '{}');
update public.profiles set role = 'ADMIN'
where id = '22222222-2222-4222-8222-222222222222';
insert into public.sections (id, name, slug)
values ('33333333-3333-4333-8333-333333333333', 'Other', 'other');
insert into public.topics (id, section_id, name, slug)
values ('44444444-4444-4444-8444-444444444444',
  '33333333-3333-4333-8333-333333333333', 'Other topic', 'other-topic');

select id as qa_section from public.sections where slug = 'qa' \gset
select id as varc_section from public.sections where slug = 'varc' \gset
select id as dilr_section from public.sections where slug = 'dilr' \gset
select id as qa_topic from public.topics where slug = 'arithmetic' and parent_id is null \gset
select id as varc_topic from public.topics where slug = 'reading-comprehension' and parent_id is null \gset
select id as dilr_topic from public.topics where slug = 'tables' and parent_id is null \gset
select id as other_section from public.sections where slug = 'other' \gset
select id as other_topic from public.topics where slug = 'other-topic' \gset

set local role authenticated;
set local "request.jwt.claim.sub" = '22222222-2222-4222-8222-222222222222';
set local "request.jwt.claims" = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';

select public.save_admin_question(jsonb_build_object(
  'section_id', :'qa_section', 'topic_id', :'qa_topic',
  'title', 'Editor MCQ', 'question_text', E'Paragraph one.\n\nParagraph two.',
  'question_type', 'MCQ', 'difficulty', 'MEDIUM', 'correct_index', '2',
  'options', jsonb_build_array(
    jsonb_build_object('label', 'A', 'text', 'First'),
    jsonb_build_object('label', 'B', 'text', 'Second'),
    jsonb_build_object('label', 'C', 'text', 'Third'),
    jsonb_build_object('label', 'D', 'text', 'Fourth')
  ),
  'explanation', 'The third option is correct.',
  'solution_steps', jsonb_build_array(jsonb_build_object('step', 'Compare values'))
)) as mcq_id \gset

select admin_editor_test.assert_true(
  (select status = 'DRAFT' and created_by = auth.uid()
    from public.questions where id = :'mcq_id'::uuid),
  'new MCQ is a draft owned by the authenticated admin'
);
select admin_editor_test.assert_true(
  (select count(*) = 4 from public.question_options where question_id = :'mcq_id'::uuid),
  'MCQ contains four options'
);
select admin_editor_test.assert_true(
  (select o.option_label = 'C' and a.correct_answer is null
      and a.explanation = 'The third option is correct.'
      and a.solution_steps = '[{"step":"Compare values"}]'::jsonb
    from public.question_answers as a
    join public.question_options as o
      on o.question_id = a.question_id and o.id = a.correct_option_id
    where a.question_id = :'mcq_id'::uuid),
  'MCQ answer key references exactly one option and stores explanation separately'
);

select public.save_admin_question(jsonb_build_object(
  'section_id', :'qa_section', 'topic_id', :'qa_topic',
  'title', 'Editor TITA', 'question_text', 'Compute the value.',
  'question_type', 'TITA', 'difficulty', 'EASY', 'correct_answer', '-2.50'
)) as tita_id \gset
select admin_editor_test.assert_true(
  (select a.correct_option_id is null and a.correct_answer = '-2.50'
    from public.question_answers as a where a.question_id = :'tita_id'::uuid),
  'TITA answer is stored in the separate answer table'
);

select public.save_admin_question_set(jsonb_build_object(
  'section_id', :'varc_section', 'title', 'VARC passage set',
  'difficulty', 'MEDIUM', 'passage_content', 'Shared passage'
)) as passage_set_id \gset
select public.save_admin_question_set(jsonb_build_object(
  'section_id', :'dilr_section', 'title', 'DILR dataset set',
  'difficulty', 'HARD', 'dataset', '{"columns":["A","B"],"rows":[[1,2]]}'::jsonb
)) as dataset_set_id \gset
select admin_editor_test.assert_true(
  (select passage_content = 'Shared passage' and dataset is null
    from public.question_sets where id = :'passage_set_id'::uuid),
  'VARC set stores shared passage content'
);
select admin_editor_test.assert_true(
  (select dataset = '{"columns":["A","B"],"rows":[[1,2]]}'::jsonb
    from public.question_sets where id = :'dataset_set_id'::uuid),
  'DILR set stores structured dataset content'
);

select public.save_admin_question_set(jsonb_build_object(
  'id', :'passage_set_id', 'section_id', :'varc_section',
  'title', 'Edited VARC passage set', 'difficulty', 'MEDIUM',
  'passage_content', 'Updated shared passage'
)) as edited_set_id \gset
select admin_editor_test.assert_true(
  (select title = 'Edited VARC passage set' and passage_content = 'Updated shared passage'
    from public.question_sets where id = :'edited_set_id'::uuid),
  'admin can edit a set that contains only draft questions'
);

select public.save_admin_question(jsonb_build_object(
  'section_id', :'varc_section', 'topic_id', :'varc_topic',
  'question_set_id', :'passage_set_id', 'title', 'VARC passage question',
  'question_text', 'Question about the shared passage.',
  'question_type', 'TITA', 'difficulty', 'MEDIUM', 'correct_answer', '4'
)) as passage_question_id \gset
select public.save_admin_question(jsonb_build_object(
  'section_id', :'dilr_section', 'topic_id', :'dilr_topic',
  'question_set_id', :'dataset_set_id', 'title', 'DILR dataset question',
  'question_text', 'Question about the shared dataset.',
  'question_type', 'TITA', 'difficulty', 'HARD', 'correct_answer', '8'
)) as dataset_question_id \gset
select admin_editor_test.assert_true(
  (select question_set_id = :'passage_set_id'::uuid and section_id = :'varc_section'::uuid
    from public.questions where id = :'passage_question_id'::uuid)
  and (select question_set_id = :'dataset_set_id'::uuid and section_id = :'dilr_section'::uuid
    from public.questions where id = :'dataset_question_id'::uuid),
  'VARC and DILR questions can reference same-section sets'
);

select admin_editor_test.expect_error(format(
  'select public.save_admin_question(%L::jsonb)',
  jsonb_build_object(
    'section_id', :'qa_section', 'topic_id', :'qa_topic',
    'title', 'Invalid MCQ', 'question_text', 'Question',
    'question_type', 'MCQ', 'difficulty', 'EASY', 'correct_index', '4',
    'options', jsonb_build_array(
      jsonb_build_object('label', 'A', 'text', 'First'),
      jsonb_build_object('label', 'B', 'text', 'Second'),
      jsonb_build_object('label', 'C', 'text', 'Third'),
      jsonb_build_object('label', 'D', 'text', 'Fourth')
    )
  )::text
), '22023');
select admin_editor_test.expect_error(format(
  'select public.save_admin_question(%L::jsonb)',
  jsonb_build_object(
    'section_id', :'other_section', 'topic_id', :'other_topic',
    'title', 'Unsupported section', 'question_text', 'Question',
    'question_type', 'TITA', 'difficulty', 'EASY', 'correct_answer', '1'
  )::text
), '22023');
select admin_editor_test.expect_error(format(
  'select public.save_admin_question_set(%L::jsonb)',
  jsonb_build_object(
    'section_id', :'other_section', 'title', 'Unsupported set',
    'difficulty', 'EASY', 'passage_content', 'Context'
  )::text
), '22023');
select admin_editor_test.expect_error(format(
  'select public.save_admin_question(%L::jsonb)',
  jsonb_build_object(
    'section_id', :'qa_section', 'topic_id', :'qa_topic',
    'title', 'Invalid TITA', 'question_text', 'Question',
    'question_type', 'TITA', 'difficulty', 'EASY', 'correct_answer', '1e3'
  )::text
), '22023');
select admin_editor_test.expect_error(format(
  'select public.save_admin_question(%L::jsonb)',
  jsonb_build_object(
    'section_id', :'qa_section', 'topic_id', :'varc_topic',
    'title', 'Invalid topic section', 'question_text', 'Question',
    'question_type', 'TITA', 'difficulty', 'EASY', 'correct_answer', '1'
  )::text
), '22023');
select admin_editor_test.expect_error(format(
  'select public.save_admin_question(%L::jsonb)',
  jsonb_build_object(
    'section_id', :'qa_section', 'topic_id', :'qa_topic',
    'question_set_id', :'passage_set_id',
    'title', 'Invalid set section', 'question_text', 'Question',
    'question_type', 'TITA', 'difficulty', 'EASY', 'correct_answer', '1'
  )::text
), '22023');
select admin_editor_test.assert_true(
  not exists (select 1 from public.questions where title in ('Invalid MCQ', 'Invalid TITA', 'Invalid topic section', 'Invalid set section')),
  'rejected operations leave no partial questions'
);

select public.save_admin_question(jsonb_build_object(
  'id', :'tita_id', 'section_id', :'qa_section', 'topic_id', :'qa_topic',
  'title', 'Edited draft TITA', 'question_text', 'Updated prompt.',
  'question_type', 'TITA', 'difficulty', 'HARD', 'correct_answer', '7'
)) as edited_id \gset
select admin_editor_test.assert_true(
  (select title = 'Edited draft TITA' and difficulty = 'HARD'
    from public.questions where id = :'edited_id'::uuid),
  'admin can edit an existing draft'
);

reset role;
update public.questions set status = 'PUBLISHED' where id = :'edited_id'::uuid;
set local role authenticated;
select admin_editor_test.expect_error(format(
  'select public.save_admin_question(%L::jsonb)',
  jsonb_build_object(
    'id', :'edited_id', 'section_id', :'qa_section', 'topic_id', :'qa_topic',
    'title', 'Must stay published', 'question_text', 'Question',
    'question_type', 'TITA', 'difficulty', 'HARD', 'correct_answer', '7'
  )::text
), '22023');
reset role;
update public.questions set status = 'ARCHIVED' where id = :'edited_id'::uuid;
set local role authenticated;
select admin_editor_test.expect_error(format(
  'select public.save_admin_question(%L::jsonb)',
  jsonb_build_object(
    'id', :'edited_id', 'section_id', :'qa_section', 'topic_id', :'qa_topic',
    'title', 'Must stay archived', 'question_text', 'Question',
    'question_type', 'TITA', 'difficulty', 'HARD', 'correct_answer', '7'
  )::text
), '22023');
select admin_editor_test.assert_true(
  (select status = 'ARCHIVED' and title = 'Edited draft TITA'
    from public.questions where id = :'edited_id'::uuid),
  'failed edits do not restore or modify archived questions'
);

reset role;
update public.questions set status = 'PUBLISHED' where id = :'passage_question_id'::uuid;
set local role authenticated;
select admin_editor_test.expect_error(format(
  'select public.save_admin_question_set(%L::jsonb)',
  jsonb_build_object(
    'id', :'passage_set_id', 'section_id', :'varc_section',
    'title', 'Must stay read only', 'difficulty', 'MEDIUM',
    'passage_content', 'Do not replace'
  )::text
), '22023');
select admin_editor_test.assert_true(
  (select title = 'Edited VARC passage set'
    from public.question_sets where id = :'passage_set_id'::uuid),
  'failed set edits preserve shared context used by a published question'
);

set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","user_metadata":{"role":"ADMIN"}}';
select admin_editor_test.assert_true(
  (select count(*) = 0 from public.questions
    where id in (:'mcq_id'::uuid, :'tita_id'::uuid, :'dataset_question_id'::uuid, :'edited_id'::uuid)
      and status in ('DRAFT', 'ARCHIVED')),
  'students cannot read draft or archived question content'
);
select admin_editor_test.assert_true(
  (select count(*) = 0 from public.question_answers),
  'students cannot read answer keys or explanations'
);
select admin_editor_test.assert_true(
  (select count(*) = 0 from public.question_options where question_id = :'mcq_id'::uuid),
  'students cannot read options belonging to a draft'
);
select admin_editor_test.assert_true(
  (select count(*) = 1 from public.question_sets where id = :'passage_set_id'::uuid),
  'students can read shared passage context for a published question'
);
select admin_editor_test.expect_error(format(
  'select public.save_admin_question(%L::jsonb)',
  jsonb_build_object(
    'section_id', :'qa_section', 'topic_id', :'qa_topic',
    'title', 'Student-created question', 'question_text', 'Question',
    'question_type', 'TITA', 'difficulty', 'EASY', 'correct_answer', '1'
  )::text
), '42501');
select admin_editor_test.expect_error(
  'update public.question_options set option_text = ''changed'' where question_id = ''' || :'mcq_id' || '''::uuid',
  '42501'
);
select admin_editor_test.expect_error(
  'update public.question_answers set correct_answer = ''99'' where question_id = ''' || :'mcq_id' || '''::uuid',
  '42501'
);
reset role;
select admin_editor_test.assert_true(
  (select option_text = 'Third' from public.question_options
    where question_id = :'mcq_id'::uuid and option_label = 'C'),
  'student cannot modify options'
);

rollback;
select 'Admin draft editor assertions passed' as result;
