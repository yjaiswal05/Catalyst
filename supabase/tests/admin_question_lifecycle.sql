\set ON_ERROR_STOP on
\ir test_database_guard.sql

-- Run only against an isolated database after migrations 0001-0006 and auth_stub.sql.
begin;
create schema lifecycle_test;
grant usage on schema lifecycle_test to authenticated;
grant usage on schema lifecycle_test to anon;

create function lifecycle_test.assert_true(ok boolean, description text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Assertion failed: %', description; end if;
end;
$$;
create function lifecycle_test.expect_error(command text, expected_state text)
returns void language plpgsql as $$
declare actual_state text;
begin
  begin execute command; exception when others then actual_state := sqlstate; end;
  if actual_state is distinct from expected_state then
    raise exception 'Expected SQLSTATE %, got % for %', expected_state, actual_state, command;
  end if;
end;
$$;
grant execute on all functions in schema lifecycle_test to authenticated;
grant execute on function lifecycle_test.expect_error(text, text) to anon;

insert into auth.users(id, raw_user_meta_data) values
  ('55555555-5555-4555-8555-555555555551', '{}'),
  ('55555555-5555-4555-8555-555555555552', '{}');
update public.profiles set role = 'ADMIN'
where id = '55555555-5555-4555-8555-555555555552';

select id as qa_section from public.sections where slug = 'qa' \gset
select id as dilr_section from public.sections where slug = 'dilr' \gset
select id as varc_section from public.sections where slug = 'varc' \gset
select id as arithmetic from public.topics where slug = 'arithmetic' and parent_id is null \gset
select id as percentages from public.topics where slug = 'percentages' \gset
select id as tables from public.topics where slug = 'tables' and parent_id is null \gset
select id as varc_topic from public.topics where slug = 'reading-comprehension' and parent_id is null \gset

select lifecycle_test.assert_true(
  catalyst_private.question_set_dataset_is_valid(null::jsonb)
    and catalyst_private.question_set_dataset_is_valid(
    '{"columns":["A","B"],"rows":[[1,"two"],[null,true]]}'::jsonb
  ),
  'optional null datasets and canonical tables with scalar cells are valid'
);
select lifecycle_test.assert_true(
  catalyst_private.question_set_dataset_is_valid('{"columns":["A"],"rows":[]}'::jsonb)
    and catalyst_private.question_set_dataset_is_valid(
      '{"columns":["A","B"],"rows":[[1,"two"],[null,false]]}'::jsonb
    ),
  'canonical table datasets with empty rows or scalar cells remain valid'
);
select lifecycle_test.assert_true(
  not catalyst_private.question_set_dataset_is_valid('{}'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('null'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('[]'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('[["A"],[1]]'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('[{"A":1}]'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('[1,"two"]'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('{"columns":["A"]}'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('{"columns":"A","rows":[]}'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('{"columns":["A"],"rows":"bad"}'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('{"columns":["A","B"],"rows":[[1]]}'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('{"columns":[""],"rows":[]}'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('{"columns":["A","A"],"rows":[]}'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('{"columns":["A"," A "],"rows":[]}'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('{"columns":["A"],"rows":[[{"nested":true}]]}'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('{"custom":{"nested":[1]}}'::jsonb)
    and not catalyst_private.question_set_dataset_is_valid('7'::jsonb),
  'malformed tables, duplicate columns, top-level arrays, and unsupported root values are invalid'
);

-- Create a complete question and an intentionally invalid deferred answer reference.
insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
values ('55555555-5555-4555-8555-555555555561', :'qa_section', :'arithmetic',
  'Fixture MCQ', 'Choose the correct option.', 'MCQ', 'MEDIUM');
insert into public.question_options(id, question_id, option_label, option_text, display_order) values
  ('55555555-5555-4555-8555-555555555571', '55555555-5555-4555-8555-555555555561', 'A', 'One', 0),
  ('55555555-5555-4555-8555-555555555572', '55555555-5555-4555-8555-555555555561', 'B', 'Two', 1),
  ('55555555-5555-4555-8555-555555555573', '55555555-5555-4555-8555-555555555561', 'C', 'Three', 2),
  ('55555555-5555-4555-8555-555555555574', '55555555-5555-4555-8555-555555555561', 'D', 'Four', 3);
insert into public.question_answers(question_id, correct_option_id, explanation, solution_steps)
values ('55555555-5555-4555-8555-555555555561', '55555555-5555-4555-8555-555555555573',
  'Option C is correct.', '["Compare the options"]'::jsonb);

insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
values ('55555555-5555-4555-8555-555555555562', :'qa_section', :'arithmetic',
  'Missing answer fixture', 'Compute a value.', 'TITA', 'EASY');
insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
values ('55555555-5555-4555-8555-555555555563', :'qa_section', :'arithmetic',
  'Foreign option fixture', 'Choose an option.', 'MCQ', 'EASY');
insert into public.question_options(question_id, option_label, option_text, display_order) values
  ('55555555-5555-4555-8555-555555555563', 'A', 'One', 0),
  ('55555555-5555-4555-8555-555555555563', 'B', 'Two', 1),
  ('55555555-5555-4555-8555-555555555563', 'C', 'Three', 2),
  ('55555555-5555-4555-8555-555555555563', 'D', 'Four', 3);
insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
values ('55555555-5555-4555-8555-555555555564', :'qa_section', :'arithmetic',
  'Invalid TITA answer fixture', 'Compute a value.', 'TITA', 'EASY');
select lifecycle_test.expect_error(
  'insert into public.question_answers(question_id, correct_answer) values (''55555555-5555-4555-8555-555555555562'', ''1e3'')',
  '23514'
);
set constraints all immediate;
alter table public.question_answers drop constraint question_answers_format_check;
insert into public.question_answers(question_id, correct_answer)
values ('55555555-5555-4555-8555-555555555564', '1e3');
set constraints all immediate;

insert into public.topics(id, section_id, parent_id, name, slug) values
  ('55555555-5555-4555-8555-555555555586', :'qa_section', :'arithmetic', 'Lifecycle Cycle A', 'lifecycle-cycle-a'),
  ('55555555-5555-4555-8555-555555555587', :'qa_section', '55555555-5555-4555-8555-555555555586', 'Lifecycle Cycle B', 'lifecycle-cycle-b');
alter table public.topics disable trigger topics_check_hierarchy;
update public.topics
set parent_id = '55555555-5555-4555-8555-555555555587'
where id = '55555555-5555-4555-8555-555555555586';
alter table public.topics enable trigger topics_check_hierarchy;
insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
values ('55555555-5555-4555-8555-555555555588', :'qa_section', '55555555-5555-4555-8555-555555555586',
  'Cyclic topic fixture', 'Compute a value.', 'TITA', 'EASY');
insert into public.question_answers(question_id, correct_answer)
values ('55555555-5555-4555-8555-555555555588', '8');
set constraints all immediate;

alter table public.questions drop constraint questions_question_type_check;
alter table public.questions drop constraint questions_difficulty_check;
alter table public.questions alter column question_type drop not null;
alter table public.questions alter column difficulty drop not null;
insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
values
  ('55555555-5555-4555-8555-555555555589', :'qa_section', :'arithmetic',
    'Null type fixture', 'Compute a value.', null, 'EASY'),
  ('55555555-5555-4555-8555-555555555590', :'qa_section', :'arithmetic',
    'Invalid type fixture', 'Compute a value.', 'OTHER', 'EASY'),
  ('55555555-5555-4555-8555-555555555591', :'qa_section', :'arithmetic',
    'Null difficulty fixture', 'Compute a value.', 'TITA', null),
  ('55555555-5555-4555-8555-555555555592', :'qa_section', :'arithmetic',
    'Invalid difficulty fixture', 'Compute a value.', 'TITA', 'EXTREME');

set local role authenticated;
set local "request.jwt.claim.sub" = '55555555-5555-4555-8555-555555555552';
set local "request.jwt.claims" = '{"sub":"55555555-5555-4555-8555-555555555552","role":"authenticated"}';

select lifecycle_test.expect_error(
  format(
    'select public.save_admin_question(jsonb_build_object(''section_id'', %L::uuid, ''topic_id'', %L::uuid, ''title'', %L, ''question_text'', %L, ''question_type'', %L, ''difficulty'', %L, ''correct_answer'', %L))',
    :'qa_section',
    '55555555-5555-4555-8555-555555555586',
    'Cycle guard editor fixture',
    'Compute a value.',
    'TITA',
    'EASY',
    '1'
  ),
  '22023'
);

select public.save_admin_question(jsonb_build_object(
  'section_id', :'qa_section', 'topic_id', :'percentages',
  'title', 'Lifecycle TITA', 'question_text', 'Compute the value.',
  'question_type', 'TITA', 'difficulty', 'MEDIUM', 'correct_answer', '10.00',
  'explanation', 'The exact numeric result is ten.',
  'solution_steps', jsonb_build_array('Substitute the values', 'Simplify')
)) as tita_id \gset
select public.save_admin_question(jsonb_build_object(
  'section_id', :'varc_section', 'topic_id', :'varc_topic',
  'title', 'VARC standalone fixture', 'question_text', 'Read the passage.',
  'question_type', 'TITA', 'difficulty', 'MEDIUM', 'correct_answer', '1'
)) as standalone_varc_question_id \gset
select public.save_admin_question(jsonb_build_object(
  'section_id', :'dilr_section', 'topic_id', :'tables',
  'title', 'DILR standalone fixture', 'question_text', 'Use the dataset.',
  'question_type', 'TITA', 'difficulty', 'HARD', 'correct_answer', '1'
)) as standalone_dilr_question_id \gset
select public.save_admin_question_set(jsonb_build_object(
  'section_id', :'dilr_section', 'title', 'Lifecycle dataset',
  'difficulty', 'HARD', 'dataset', '{"columns":["A","B"],"rows":[[1,2]]}'::jsonb
)) as dataset_set_id \gset
select public.save_admin_question(jsonb_build_object(
  'section_id', :'dilr_section', 'topic_id', :'tables',
  'question_set_id', :'dataset_set_id', 'title', 'Lifecycle DILR',
  'question_text', 'Use the shared dataset.', 'question_type', 'TITA',
  'difficulty', 'HARD', 'correct_answer', '3'
)) as dataset_question_id \gset
select public.save_admin_question_set(jsonb_build_object(
  'section_id', :'dilr_section', 'title', 'Malformed dataset fixture',
  'difficulty', 'HARD', 'dataset', '{"columns":["A","B"],"rows":[[1]]}'::jsonb
)) as malformed_dataset_set_id \gset
select public.save_admin_question(jsonb_build_object(
  'section_id', :'dilr_section', 'topic_id', :'tables',
  'question_set_id', :'malformed_dataset_set_id', 'title', 'Malformed dataset question',
  'question_text', 'Use the malformed shared dataset.', 'question_type', 'TITA',
  'difficulty', 'HARD', 'correct_answer', '4'
)) as malformed_dataset_question_id \gset
select public.save_admin_question_set(jsonb_build_object(
  'section_id', :'dilr_section', 'title', 'Array dataset fixture',
  'difficulty', 'HARD', 'dataset', '[["A"],[1]]'::jsonb
)) as array_dataset_set_id \gset
select public.save_admin_question(jsonb_build_object(
  'section_id', :'dilr_section', 'topic_id', :'tables',
  'question_set_id', :'array_dataset_set_id', 'title', 'Array dataset question',
  'question_text', 'Use the shared dataset.', 'question_type', 'TITA',
  'difficulty', 'HARD', 'correct_answer', '4'
)) as array_dataset_question_id \gset
select public.save_admin_question_set(jsonb_build_object(
  'section_id', :'varc_section', 'title', 'VARC passage fixture',
  'difficulty', 'MEDIUM', 'passage_content', 'A shared reading passage.'
)) as passage_set_id \gset
select public.save_admin_question(jsonb_build_object(
  'section_id', :'varc_section', 'topic_id', :'varc_topic',
  'question_set_id', :'passage_set_id', 'title', 'Passage question',
  'question_text', 'What does the passage establish?', 'question_type', 'TITA',
  'difficulty', 'MEDIUM', 'correct_answer', '1'
)) as passage_question_id \gset
select public.save_admin_question_set(jsonb_build_object(
  'section_id', :'varc_section', 'title', 'Missing passage fixture',
  'difficulty', 'MEDIUM'
)) as missing_passage_set_id \gset
select public.save_admin_question(jsonb_build_object(
  'section_id', :'varc_section', 'topic_id', :'varc_topic',
  'question_set_id', :'missing_passage_set_id', 'title', 'Missing passage question',
  'question_text', 'What does the passage establish?', 'question_type', 'TITA',
  'difficulty', 'MEDIUM', 'correct_answer', '1'
)) as missing_passage_question_id \gset
select public.save_admin_question_set(jsonb_build_object(
  'section_id', :'varc_section', 'title', 'Empty passage fixture',
  'difficulty', 'MEDIUM', 'passage_content', '   '
)) as empty_passage_set_id \gset
select public.save_admin_question(jsonb_build_object(
  'section_id', :'varc_section', 'topic_id', :'varc_topic',
  'question_set_id', :'empty_passage_set_id', 'title', 'Empty passage question',
  'question_text', 'What does the passage establish?', 'question_type', 'TITA',
  'difficulty', 'MEDIUM', 'correct_answer', '1'
)) as empty_passage_question_id \gset
select public.save_admin_question_set(jsonb_build_object(
  'section_id', :'varc_section', 'title', 'VARC dataset without passage fixture',
  'difficulty', 'MEDIUM', 'dataset', '{"columns":["Value"],"rows":[[1]]}'::jsonb
)) as varc_dataset_without_passage_set_id \gset
select public.save_admin_question(jsonb_build_object(
  'section_id', :'varc_section', 'topic_id', :'varc_topic',
  'question_set_id', :'varc_dataset_without_passage_set_id', 'title', 'VARC dataset without passage question',
  'question_text', 'What does the passage establish?', 'question_type', 'TITA',
  'difficulty', 'MEDIUM', 'correct_answer', '1'
)) as varc_dataset_without_passage_question_id \gset
select public.save_admin_question_set(jsonb_build_object(
  'section_id', :'dilr_section', 'title', 'DILR missing dataset fixture',
  'difficulty', 'HARD'
)) as missing_dilr_dataset_set_id \gset
select public.save_admin_question(jsonb_build_object(
  'section_id', :'dilr_section', 'topic_id', :'tables',
  'question_set_id', :'missing_dilr_dataset_set_id', 'title', 'DILR missing dataset question',
  'question_text', 'Use the shared dataset.', 'question_type', 'TITA',
  'difficulty', 'HARD', 'correct_answer', '1'
)) as missing_dilr_dataset_question_id \gset

select lifecycle_test.assert_true(
  (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555561', 'review')->'errors') = '[]'::jsonb,
  'valid MCQ passes review validation'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'tita_id'::uuid, 'review')->'errors') = '[]'::jsonb,
  'standalone QA question remains valid'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'standalone_varc_question_id'::uuid, 'review')->'errors')
    @> '["VARC questions require a question set containing non-empty passage content."]'::jsonb
    and (public.admin_question_lifecycle(:'standalone_dilr_question_id'::uuid, 'review')->'errors')
      @> '["DILR questions require a question set containing a valid dataset."]'::jsonb,
  'VARC and DILR questions cannot be published without a question set'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'dataset_question_id'::uuid, 'review')->'errors') = '[]'::jsonb,
  'question with renderer-supported structured dataset passes validation'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'malformed_dataset_question_id'::uuid, 'review')->'errors')
    @> '["Question set dataset must use the supported table structure."]'::jsonb,
  'malformed table datasets are reported before publication'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'array_dataset_question_id'::uuid, 'review')->'errors')
    @> '["Question set dataset must use the supported table structure."]'::jsonb,
  'top-level array datasets are rejected before publication'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'passage_question_id'::uuid, 'review')->'errors') = '[]'::jsonb
    and (public.admin_question_lifecycle(:'missing_passage_question_id'::uuid, 'review')->'errors')
      @> '["VARC question sets require non-empty passage content."]'::jsonb
    and (public.admin_question_lifecycle(:'empty_passage_question_id'::uuid, 'review')->'errors')
      @> '["VARC question sets require non-empty passage content."]'::jsonb
    and (public.admin_question_lifecycle(:'varc_dataset_without_passage_question_id'::uuid, 'review')->'errors')
      @> '["VARC question sets require non-empty passage content."]'::jsonb,
  'VARC requires non-empty passage content even if a dataset is present'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'missing_dilr_dataset_question_id'::uuid, 'review')->'errors')
    @> '["DILR question sets require a valid dataset."]'::jsonb,
  'DILR question sets require a dataset'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555562', 'review')->'errors')
    @> '["An answer key is required."]'::jsonb,
  'missing answer key is reported before publication'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555564', 'review')->'errors')
    @> '["TITA answer must be a valid integer or decimal."]'::jsonb,
  'malformed TITA answer is rejected'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555588', 'review')->'errors')
    @> '["Topic ancestry contains a cycle."]'::jsonb,
  'cyclic topic ancestry is explicitly reported'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555589', 'review')->'errors')
    @> '["Question type must be MCQ or TITA."]'::jsonb
    and (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555590', 'review')->'errors')
      @> '["Question type must be MCQ or TITA."]'::jsonb
    and (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555591', 'review')->'errors')
      @> '["Difficulty is invalid."]'::jsonb
    and (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555592', 'review')->'errors')
      @> '["Difficulty is invalid."]'::jsonb,
  'null and unsupported question types and difficulties are reported'
);

select lifecycle_test.assert_true(
  (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555561', 'publish')->>'status') = 'PUBLISHED',
  'valid MCQ publishes'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'tita_id'::uuid, 'publish')->>'status') = 'PUBLISHED',
  'valid TITA publishes'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'dataset_question_id'::uuid, 'publish')->>'status') = 'PUBLISHED',
  'question associated with same-section set publishes'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'malformed_dataset_question_id'::uuid, 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = :'malformed_dataset_question_id'::uuid),
  'malformed shared dataset leaves the question unchanged'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'array_dataset_question_id'::uuid, 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = :'array_dataset_question_id'::uuid),
  'unsupported top-level array dataset leaves the question unchanged'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'passage_question_id'::uuid, 'publish')->>'status') = 'PUBLISHED'
    and (public.admin_question_lifecycle(:'missing_passage_question_id'::uuid, 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = :'missing_passage_question_id'::uuid)
    and (public.admin_question_lifecycle(:'varc_dataset_without_passage_question_id'::uuid, 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = :'varc_dataset_without_passage_question_id'::uuid)
    and (public.admin_question_lifecycle(:'missing_dilr_dataset_question_id'::uuid, 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = :'missing_dilr_dataset_question_id'::uuid),
  'valid VARC passage publishes while missing VARC passage or DILR dataset leaves questions unchanged'
);
select public.admin_question_lifecycle(:'dataset_question_id'::uuid, 'archive');
reset role;
update public.question_sets
set dataset = '[["A"],[1]]'::jsonb
where id = :'dataset_set_id'::uuid;
set local role authenticated;
set local "request.jwt.claim.sub" = '55555555-5555-4555-8555-555555555552';
set local "request.jwt.claims" = '{"sub":"55555555-5555-4555-8555-555555555552","role":"authenticated"}';
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'dataset_question_id'::uuid, 'restore')->'errors')
    @> '["Question set dataset must use the supported table structure."]'::jsonb
    and (select status = 'ARCHIVED' from public.questions where id = :'dataset_question_id'::uuid),
  'malformed dataset prevents restore and leaves the question archived'
);
reset role;
update public.question_sets
set dataset = null
where id = :'dataset_set_id'::uuid;
set local role authenticated;
set local "request.jwt.claim.sub" = '55555555-5555-4555-8555-555555555552';
set local "request.jwt.claims" = '{"sub":"55555555-5555-4555-8555-555555555552","role":"authenticated"}';
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'dataset_question_id'::uuid, 'restore')->'errors')
    @> '["DILR question sets require a valid dataset."]'::jsonb
    and (select status = 'ARCHIVED' from public.questions where id = :'dataset_question_id'::uuid),
  'missing DILR dataset prevents restore and leaves the question archived'
);
reset role;
update public.question_sets
set dataset = '{"columns":["A","B"],"rows":[[1,2]]}'::jsonb
where id = :'dataset_set_id'::uuid;
set local role authenticated;
set local "request.jwt.claim.sub" = '55555555-5555-4555-8555-555555555552';
set local "request.jwt.claims" = '{"sub":"55555555-5555-4555-8555-555555555552","role":"authenticated"}';
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'dataset_question_id'::uuid, 'restore')->>'status') = 'PUBLISHED',
  'valid dataset allows an archived question to be restored'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555562', 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = '55555555-5555-4555-8555-555555555562'),
  'failed publication leaves the question unchanged'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555564', 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = '55555555-5555-4555-8555-555555555564')
    and (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555588', 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = '55555555-5555-4555-8555-555555555588'),
  'invalid TITA and cyclic-topic publication attempts leave all questions unchanged'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'standalone_varc_question_id'::uuid, 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = :'standalone_varc_question_id'::uuid)
    and (public.admin_question_lifecycle(:'standalone_dilr_question_id'::uuid, 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = :'standalone_dilr_question_id'::uuid)
    and (public.admin_question_lifecycle(:'empty_passage_question_id'::uuid, 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = :'empty_passage_question_id'::uuid),
  'missing VARC/DILR sets and empty VARC passage leave questions unchanged'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555589', 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = '55555555-5555-4555-8555-555555555589'),
  'null question type cannot be published'
);

reset role;
delete from public.questions where id in (
  '55555555-5555-4555-8555-555555555589',
  '55555555-5555-4555-8555-555555555590',
  '55555555-5555-4555-8555-555555555591',
  '55555555-5555-4555-8555-555555555592'
);
alter table public.questions alter column question_type set not null;
alter table public.questions alter column difficulty set not null;
alter table public.questions add constraint questions_question_type_check
  check (question_type in ('MCQ', 'TITA'));
alter table public.questions add constraint questions_difficulty_check
  check (difficulty in ('EASY', 'MEDIUM', 'HARD'));
delete from public.question_answers where question_id = '55555555-5555-4555-8555-555555555564';
alter table public.question_answers add constraint question_answers_format_check check (
  (correct_option_id is not null and correct_answer is null)
  or (
    correct_option_id is null and correct_answer is not null
    and correct_answer ~ '^[+-]?([0-9]+([.][0-9]+)?|[.][0-9]+)$'
  )
);
set constraints question_answers_option_question_fkey deferred;
set constraints questions_consistency, question_options_consistency, question_answers_consistency deferred;
insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
values ('55555555-5555-4555-8555-555555555565', :'qa_section', :'arithmetic',
  'Invalid MCQ answer fixture', 'Choose an option.', 'MCQ', 'EASY');
insert into public.question_options(id, question_id, option_label, option_text, display_order) values
  ('55555555-5555-4555-8555-555555555575', '55555555-5555-4555-8555-555555555565', 'A', 'Five', 0),
  ('55555555-5555-4555-8555-555555555576', '55555555-5555-4555-8555-555555555565', 'B', 'Six', 1),
  ('55555555-5555-4555-8555-555555555577', '55555555-5555-4555-8555-555555555565', 'C', 'Seven', 2),
  ('55555555-5555-4555-8555-555555555578', '55555555-5555-4555-8555-555555555565', 'D', 'Eight', 3);
insert into public.question_answers(question_id, correct_answer)
values ('55555555-5555-4555-8555-555555555565', '1');
insert into public.question_answers(question_id, correct_option_id)
values ('55555555-5555-4555-8555-555555555563', '55555555-5555-4555-8555-555555555571');
set local role authenticated;

set local "request.jwt.claim.sub" = '55555555-5555-4555-8555-555555555551';
set local "request.jwt.claims" = '{"sub":"55555555-5555-4555-8555-555555555551","role":"authenticated"}';
select public.submit_question_attempt(
  :'tita_id'::uuid,
  '55555555-5555-4555-8555-555555555581',
  null,
  '10'
);
insert into public.question_bookmarks(student_id, question_id)
values ('55555555-5555-4555-8555-555555555551', :'tita_id'::uuid);

set local "request.jwt.claim.sub" = '55555555-5555-4555-8555-555555555552';
set local "request.jwt.claims" = '{"sub":"55555555-5555-4555-8555-555555555552","role":"authenticated"}';
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555563', 'review')->'errors')
    @> '["Select one correct option belonging to this question."]'::jsonb
    and (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555563', 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = '55555555-5555-4555-8555-555555555563')
    and (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555565', 'review')->'errors')
      @> '["Select one correct option belonging to this question."]'::jsonb
    and (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555565', 'publish')->>'status') = 'DRAFT'
    and (select status = 'DRAFT' from public.questions where id = '55555555-5555-4555-8555-555555555565'),
  'foreign option ownership and MCQ numeric-answer data are rejected without publishing'
);
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'tita_id'::uuid, 'archive')->>'status') = 'ARCHIVED',
  'published question can be archived'
);
select lifecycle_test.expect_error(
  'select public.admin_question_lifecycle(''' || :'tita_id' || '''::uuid, ''archive'')',
  '22023'
);
reset role;
select lifecycle_test.assert_true(
  (select count(*) = 1 from public.question_attempts where question_id = :'tita_id'::uuid)
    and (select count(*) = 1 from public.question_bookmarks where question_id = :'tita_id'::uuid),
  'archive preserves attempts and bookmarks'
);
set local role authenticated;
set local "request.jwt.claim.sub" = '55555555-5555-4555-8555-555555555551';
set local "request.jwt.claims" = '{"sub":"55555555-5555-4555-8555-555555555551","role":"authenticated"}';
select lifecycle_test.assert_true(
  (select not question_visible and question_title is null
    from public.get_my_practice_history()
    where question_id = :'tita_id'::uuid)
    and (select not question_visible from public.get_my_bookmarks()
      where question_id = :'tita_id'::uuid)
    and (select count(*) = 0 from public.questions where id = :'tita_id'::uuid),
  'archived questions are hidden from new practice while history and bookmarks remain'
);
set local "request.jwt.claim.sub" = '55555555-5555-4555-8555-555555555552';
set local "request.jwt.claims" = '{"sub":"55555555-5555-4555-8555-555555555552","role":"authenticated"}';
update public.topics set is_active = false where id = :'arithmetic'::uuid;
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'tita_id'::uuid, 'restore')->'errors')
    @> '["Topic or one of its ancestors is unavailable or inactive."]'::jsonb
    and (select status = 'ARCHIVED' from public.questions where id = :'tita_id'::uuid),
  'restore refuses an inactive topic ancestor and leaves the question archived'
);
update public.topics set is_active = true where id = :'arithmetic'::uuid;
select lifecycle_test.assert_true(
  (public.admin_question_lifecycle(:'tita_id'::uuid, 'restore')->>'status') = 'PUBLISHED',
  'valid archived question can be restored'
);
select lifecycle_test.expect_error(
  'select public.admin_question_lifecycle(''' || :'tita_id' || '''::uuid, ''restore'')',
  '22023'
);
reset role;
select lifecycle_test.assert_true(
  (select count(*) = 1 from public.question_attempts where question_id = :'tita_id'::uuid)
    and (select count(*) = 1 from public.question_bookmarks where question_id = :'tita_id'::uuid)
    and (select title = 'Lifecycle TITA' and question_text = 'Compute the value.'
      from public.questions where id = :'tita_id'::uuid)
    and (select correct_answer = '10.00' from public.question_answers where question_id = :'tita_id'::uuid)
    and (select explanation = 'The exact numeric result is ten.'
      and solution_steps = '["Substitute the values","Simplify"]'::jsonb
      from public.question_attempts where question_id = :'tita_id'::uuid),
  'restore preserves content, answer data, attempts, and bookmarks'
);
set local role authenticated;

select lifecycle_test.assert_true(
  (public.admin_question_lifecycle('55555555-5555-4555-8555-555555555562', 'review')->'errors') <> '[]'::jsonb,
  'review errors include a failed publication validation'
);

select lifecycle_test.assert_true(
  exists (
    select 1
    from pg_catalog.pg_proc as p
    join pg_catalog.pg_roles as r on r.oid = p.proowner
    where p.oid = 'public.admin_question_lifecycle(uuid,text)'::regprocedure
      and p.prosecdef
      and p.proconfig @> array['search_path=""']
      and p.proargnames = array['p_question_id', 'p_action']::text[]
      and r.rolsuper
      and not pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
      and not pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')
      and pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
      and not exists (
        select 1 from pg_catalog.aclexplode(p.proacl) as acl
        where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
      )
  ),
  'lifecycle RPC has trusted ownership, empty search_path, no actor-id parameter, and restricted execution'
);
select lifecycle_test.assert_true(
  (
    select pg_catalog.count(*)
    from pg_catalog.pg_proc as lifecycle
    cross join pg_catalog.pg_proc as helper
    where lifecycle.oid = 'public.admin_question_lifecycle(uuid,text)'::regprocedure
      and helper.oid in (
        'catalyst_private.question_publication_errors(uuid)'::regprocedure,
        'catalyst_private.question_set_dataset_is_valid(jsonb)'::regprocedure
      )
      and helper.proowner = lifecycle.proowner
      and helper.proconfig @> array['search_path=""']
      and pg_catalog.has_function_privilege(lifecycle.proowner, helper.oid, 'EXECUTE')
      and not pg_catalog.has_function_privilege('anon', helper.oid, 'EXECUTE')
      and not pg_catalog.has_function_privilege('authenticated', helper.oid, 'EXECUTE')
      and not pg_catalog.has_function_privilege('service_role', helper.oid, 'EXECUTE')
      and not exists (
        select 1 from pg_catalog.aclexplode(helper.proacl) as acl
        where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
      )
  ) = 2,
  'private lifecycle helpers have no untrusted execute grants and are executable by the RPC owner'
);

reset role;
set local "request.jwt.claim.sub" = '';
set local "request.jwt.claims" = '{}';
set local role authenticated;
select lifecycle_test.expect_error(
  'select public.admin_question_lifecycle(''' || :'tita_id' || '''::uuid, ''archive'')',
  '28000'
);

set local "request.jwt.claim.sub" = '55555555-5555-4555-8555-555555555551';
set local "request.jwt.claims" = '{"sub":"55555555-5555-4555-8555-555555555551","role":"authenticated","user_metadata":{"role":"ADMIN"}}';
select lifecycle_test.expect_error(
  'select public.admin_question_lifecycle(''' || :'tita_id' || '''::uuid, ''archive'')',
  '42501'
);
select lifecycle_test.assert_true(
  (select count(*) = 1 from public.questions where id = '55555555-5555-4555-8555-555555555561')
    and (select count(*) = 0 from public.questions where id in (
      '55555555-5555-4555-8555-555555555562',
      '55555555-5555-4555-8555-555555555563'
    ))
    and (select count(*) = 0 from public.question_answers),
  'students see published questions only and cannot read answer keys'
);
select lifecycle_test.assert_true(
  (select question_visible and question_title = 'Lifecycle TITA'
    from public.get_my_practice_history()
    where question_id = :'tita_id'::uuid)
    and (select question_visible from public.get_my_bookmarks()
      where question_id = :'tita_id'::uuid),
  'restored question is visible again while historical records remain available'
);
select lifecycle_test.expect_error(
  'select public.admin_question_lifecycle(''' || :'tita_id' || '''::uuid, ''publish'')',
  '42501'
);
reset role;
set local role anon;
select lifecycle_test.expect_error(
  'select public.admin_question_lifecycle(''' || :'tita_id' || '''::uuid, ''archive'')',
  '42501'
);

rollback;
select 'Admin question lifecycle assertions passed' as result;
