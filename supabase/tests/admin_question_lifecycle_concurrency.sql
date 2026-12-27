\set ON_ERROR_STOP on
\ir test_database_guard.sql

-- Run only against an isolated database after migrations 0001-0006 and auth_stub.sql.
-- dblink uses local PostgreSQL connections and requires extension-creation privileges.
create extension if not exists dblink;

insert into auth.users(id, raw_user_meta_data)
values ('66666666-6666-4666-8666-666666666661', '{}');
update public.profiles set role = 'ADMIN'
where id = '66666666-6666-4666-8666-666666666661';
insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
select '66666666-6666-4666-8666-666666666662', s.id, t.id,
  'Lifecycle concurrency fixture', 'Compute a value.', 'TITA', 'EASY'
from public.sections as s
join public.topics as t on t.section_id = s.id and t.slug = 'arithmetic' and t.parent_id is null
where s.slug = 'qa';
insert into public.question_answers(question_id, correct_answer)
values ('66666666-6666-4666-8666-666666666662', '5');
insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
select '66666666-6666-4666-8666-666666666663', s.id, t.id,
  'Concurrent authoring fixture', 'Original content.', 'TITA', 'EASY'
from public.sections as s
join public.topics as t on t.section_id = s.id and t.slug = 'arithmetic' and t.parent_id is null
where s.slug = 'qa';
insert into public.question_answers(question_id, correct_answer)
values ('66666666-6666-4666-8666-666666666663', '5');
insert into public.question_sets(id, section_id, title, dataset, difficulty)
select '66666666-6666-4666-8666-666666666664', s.id, 'Concurrent set fixture',
  '{"columns":["Value"],"rows":[[1]]}'::jsonb, 'EASY'
from public.sections as s
where s.slug = 'dilr';
insert into public.questions(id, section_id, topic_id, question_set_id, title, question_text, question_type, difficulty)
select '66666666-6666-4666-8666-666666666665', s.id, t.id, '66666666-6666-4666-8666-666666666664',
  'Concurrent set question', 'Use the shared dataset.', 'TITA', 'EASY'
from public.sections as s
join public.topics as t on t.section_id = s.id and t.slug = 'tables' and t.parent_id is null
where s.slug = 'dilr';
insert into public.question_answers(question_id, correct_answer)
values ('66666666-6666-4666-8666-666666666665', '5');
insert into public.questions(id, section_id, topic_id, question_set_id, title, question_text, question_type, difficulty)
select '66666666-6666-4666-8666-666666666666', s.id, t.id, '66666666-6666-4666-8666-666666666664',
  'Concurrent set question A', 'Use the shared dataset.', 'TITA', 'EASY'
from public.sections as s
join public.topics as t on t.section_id = s.id and t.slug = 'tables' and t.parent_id is null
where s.slug = 'dilr';
insert into public.question_answers(question_id, correct_answer)
values ('66666666-6666-4666-8666-666666666666', '5');
insert into public.questions(id, section_id, topic_id, question_set_id, title, question_text, question_type, difficulty)
select '66666666-6666-4666-8666-666666666667', s.id, t.id, '66666666-6666-4666-8666-666666666664',
  'Concurrent set question B', 'Use the shared dataset.', 'TITA', 'EASY'
from public.sections as s
join public.topics as t on t.section_id = s.id and t.slug = 'tables' and t.parent_id is null
where s.slug = 'dilr';
insert into public.question_answers(question_id, correct_answer)
values ('66666666-6666-4666-8666-666666666667', '5');
insert into public.question_sets(id, section_id, title, dataset, difficulty)
select '66666666-6666-4666-8666-666666666668', s.id, 'Concurrent set-swap fixture',
  '{"columns":["Value"],"rows":[[2]]}'::jsonb, 'EASY'
from public.sections as s
where s.slug = 'dilr';
insert into public.questions(id, section_id, topic_id, question_set_id, title, question_text, question_type, difficulty)
select '66666666-6666-4666-8666-666666666671', s.id, t.id, '66666666-6666-4666-8666-666666666664',
  'Concurrent set-swap question A', 'Use the shared dataset.', 'TITA', 'EASY'
from public.sections as s
join public.topics as t on t.section_id = s.id and t.slug = 'tables' and t.parent_id is null
where s.slug = 'dilr';
insert into public.question_answers(question_id, correct_answer)
values ('66666666-6666-4666-8666-666666666671', '6');
insert into public.questions(id, section_id, topic_id, question_set_id, title, question_text, question_type, difficulty)
select '66666666-6666-4666-8666-666666666672', s.id, t.id, '66666666-6666-4666-8666-666666666668',
  'Concurrent set-swap question B', 'Use the shared dataset.', 'TITA', 'EASY'
from public.sections as s
join public.topics as t on t.section_id = s.id and t.slug = 'tables' and t.parent_id is null
where s.slug = 'dilr';
insert into public.question_answers(question_id, correct_answer)
values ('66666666-6666-4666-8666-666666666672', '7');

insert into public.topics(id, section_id, name, slug)
select '66666666-6666-4666-8666-666666666673', s.id, 'Lifecycle lock parent', 'lifecycle-lock-parent'
from public.sections as s
where s.slug = 'qa';
insert into public.topics(id, section_id, parent_id, name, slug)
select '66666666-6666-4666-8666-666666666674', parent.section_id, parent.id,
  'Lifecycle lock child', 'lifecycle-lock-child'
from public.topics as parent
where parent.id = '66666666-6666-4666-8666-666666666673';
insert into public.questions(id, section_id, topic_id, title, question_text, question_type, difficulty)
select '66666666-6666-4666-8666-666666666675', s.id, t.id,
  'Topic lock concurrency fixture', 'Compute a value.', 'TITA', 'EASY'
from public.sections as s
join public.topics as t on t.section_id = s.id
where s.slug = 'qa' and t.id = '66666666-6666-4666-8666-666666666674';
insert into public.question_answers(question_id, correct_answer)
values ('66666666-6666-4666-8666-666666666675', '5');

create function public.lifecycle_publish_retry(p_question_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
begin
  begin
    perform public.admin_question_lifecycle(p_question_id, 'publish');
  exception when lock_not_available then
    return 'retry';
  end;
  return 'published';
end;
$$;
revoke all on function public.lifecycle_publish_retry(uuid) from public, anon, service_role;
grant execute on function public.lifecycle_publish_retry(uuid) to authenticated;

create function public.lifecycle_attempt_topic_cycle(p_topic_id uuid, p_parent_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    update public.topics set parent_id = p_parent_id where id = p_topic_id;
  exception when check_violation then
    return 'cycle rejected';
  end;
  return 'updated';
end;
$$;
revoke all on function public.lifecycle_attempt_topic_cycle(uuid, uuid) from public, anon, service_role;
grant execute on function public.lifecycle_attempt_topic_cycle(uuid, uuid) to authenticated;

create sequence public.lifecycle_swap_barrier_seq;
create function public.lifecycle_swap_barrier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_arrivals bigint;
  v_attempt integer;
  v_peer_waiting boolean := false;
begin
  if old.id not in (
    '66666666-6666-4666-8666-666666666671'::uuid,
    '66666666-6666-4666-8666-666666666672'::uuid
  ) or old.question_set_id is not distinct from new.question_set_id then
    return new;
  end if;

  perform pg_catalog.nextval('public.lifecycle_swap_barrier_seq'::regclass);
  for v_attempt in 1..100 loop
    select sequence_state.last_value
    into v_arrivals
    from public.lifecycle_swap_barrier_seq as sequence_state;
    perform pg_catalog.pg_stat_clear_snapshot();
    select exists (
      select 1
      from pg_catalog.pg_stat_activity as activity
      where activity.application_name in (
        'catalyst_lifecycle_swap_a',
        'catalyst_lifecycle_swap_b'
      )
        and activity.application_name <> pg_catalog.current_setting('application_name')
        and activity.wait_event_type = 'Lock'
    ) into v_peer_waiting;
    exit when v_arrivals >= 2 or v_peer_waiting;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if v_arrivals < 2 and not v_peer_waiting then
    raise exception 'Concurrent set edits did not synchronize at the lock-order barrier';
  end if;
  return new;
end;
$$;
revoke all on function public.lifecycle_swap_barrier() from public, anon, authenticated, service_role;
create trigger aa_lifecycle_swap_barrier
  before update of question_set_id on public.questions
  for each row execute function public.lifecycle_swap_barrier();

do $$
declare
  v_section uuid;
  v_topic uuid;
  v_save_a text;
  v_save_b text;
  v_saved_a uuid;
  v_saved_b uuid;
begin
  select s.id, t.id into v_section, v_topic
  from public.sections as s
  join public.topics as t on t.section_id = s.id and t.slug = 'tables' and t.parent_id is null
  where s.slug = 'dilr';

  perform public.dblink_connect('lifecycle_swap_a',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_swap_a');
  perform public.dblink_connect('lifecycle_swap_b',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_swap_b');
  perform public.dblink_exec('lifecycle_swap_a', 'set role authenticated');
  perform public.dblink_exec('lifecycle_swap_a',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');
  perform public.dblink_exec('lifecycle_swap_b', 'set role authenticated');
  perform public.dblink_exec('lifecycle_swap_b',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');

  v_save_a := pg_catalog.format(
    'select public.save_admin_question(%L::jsonb)',
    pg_catalog.jsonb_build_object(
      'id', '66666666-6666-4666-8666-666666666671',
      'section_id', v_section,
      'topic_id', v_topic,
      'question_set_id', '66666666-6666-4666-8666-666666666668',
      'title', 'Concurrent set-swap question A',
      'question_text', 'Use the shared dataset.',
      'question_type', 'TITA',
      'difficulty', 'MEDIUM',
      'correct_answer', '8'
    )::text
  );
  v_save_b := pg_catalog.format(
    'select public.save_admin_question(%L::jsonb)',
    pg_catalog.jsonb_build_object(
      'id', '66666666-6666-4666-8666-666666666672',
      'section_id', v_section,
      'topic_id', v_topic,
      'question_set_id', '66666666-6666-4666-8666-666666666664',
      'title', 'Concurrent set-swap question B',
      'question_text', 'Use the shared dataset.',
      'question_type', 'TITA',
      'difficulty', 'MEDIUM',
      'correct_answer', '9'
    )::text
  );

  if public.dblink_send_query('lifecycle_swap_a', v_save_a) <> 1
    or public.dblink_send_query('lifecycle_swap_b', v_save_b) <> 1 then
    raise exception 'Could not start both concurrent opposite-set edits';
  end if;

  select result.question_id into v_saved_a
  from public.dblink_get_result('lifecycle_swap_a') as result(question_id uuid);
  perform result.value
  from public.dblink_get_result('lifecycle_swap_a') as result(value text);
  select result.question_id into v_saved_b
  from public.dblink_get_result('lifecycle_swap_b') as result(question_id uuid);
  perform result.value
  from public.dblink_get_result('lifecycle_swap_b') as result(value text);

  if v_saved_a is distinct from '66666666-6666-4666-8666-666666666671'::uuid
    or v_saved_b is distinct from '66666666-6666-4666-8666-666666666672'::uuid
    or (select question_set_id from public.questions
      where id = '66666666-6666-4666-8666-666666666671')
      is distinct from '66666666-6666-4666-8666-666666666668'::uuid
    or (select question_set_id from public.questions
      where id = '66666666-6666-4666-8666-666666666672')
      is distinct from '66666666-6666-4666-8666-666666666664'::uuid then
    raise exception 'Concurrent opposite-set edits did not both complete with the expected associations';
  end if;

  perform public.dblink_disconnect('lifecycle_swap_a');
  perform public.dblink_disconnect('lifecycle_swap_b');
end;
$$;

drop trigger aa_lifecycle_swap_barrier on public.questions;
drop function public.lifecycle_swap_barrier();
drop sequence public.lifecycle_swap_barrier_seq;

do $$
declare
  v_cycle_query text;
  v_outcome text;
  v_cycle_outcome text;
  v_waiting boolean := false;
  v_attempt integer;
begin
  perform public.dblink_connect('lifecycle_topic_publish',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_topic_publish');
  perform public.dblink_connect('lifecycle_topic_editor',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_topic_editor');
  perform public.dblink_exec('lifecycle_topic_publish', 'set role authenticated');
  perform public.dblink_exec('lifecycle_topic_publish',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');
  perform public.dblink_exec('lifecycle_topic_editor', 'set role authenticated');
  perform public.dblink_exec('lifecycle_topic_editor',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');

  perform public.dblink_exec('lifecycle_topic_publish', 'begin');
  perform result.topic_id
  from public.dblink('lifecycle_topic_publish',
    $q$select id from public.topics where id = '66666666-6666-4666-8666-666666666674' for share$q$
  ) as result(topic_id uuid);

  v_cycle_query := pg_catalog.format(
    'select public.lifecycle_attempt_topic_cycle(%L::uuid, %L::uuid)',
    '66666666-6666-4666-8666-666666666673',
    '66666666-6666-4666-8666-666666666674'
  );
  if public.dblink_send_query('lifecycle_topic_editor', v_cycle_query) <> 1 then
    raise exception 'Could not start concurrent topic hierarchy edit';
  end if;
  for v_attempt in 1..100 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    select exists (
      select 1 from pg_catalog.pg_stat_activity
      where application_name = 'catalyst_lifecycle_topic_editor'
        and wait_event_type = 'Lock'
    ) into v_waiting;
    exit when v_waiting;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if not v_waiting then raise exception 'Topic edit did not wait on the lifecycle-held child topic'; end if;

  select result.outcome into v_outcome
  from public.dblink('lifecycle_topic_publish',
    $q$select public.lifecycle_publish_retry('66666666-6666-4666-8666-666666666675')$q$
  ) as result(outcome text);
  if v_outcome is distinct from 'retry' then
    raise exception 'Lifecycle operation did not fail fast on a concurrent topic hierarchy edit';
  end if;
  perform public.dblink_exec('lifecycle_topic_publish', 'commit');

  select result.outcome into v_cycle_outcome
  from public.dblink_get_result('lifecycle_topic_editor') as result(outcome text);
  perform result.value
  from public.dblink_get_result('lifecycle_topic_editor') as result(value text);
  if v_cycle_outcome is distinct from 'cycle rejected'
    or (select parent_id from public.topics where id = '66666666-6666-4666-8666-666666666673') is not null
    or (select status from public.questions where id = '66666666-6666-4666-8666-666666666675')
      is distinct from 'DRAFT' then
    raise exception 'Concurrent cycle attempt was not rejected atomically';
  end if;

  perform public.dblink_disconnect('lifecycle_topic_publish');
  perform public.dblink_disconnect('lifecycle_topic_editor');
end;
$$;

drop function public.lifecycle_publish_retry(uuid);
drop function public.lifecycle_attempt_topic_cycle(uuid, uuid);

do $$
declare
  published jsonb;
  archived jsonb;
  waiting boolean := false;
  i integer;
begin
  perform public.dblink_connect('lifecycle_publish',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_publish');
  perform public.dblink_connect('lifecycle_archive',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_archive');
  perform public.dblink_exec('lifecycle_publish', 'set role authenticated');
  perform public.dblink_exec('lifecycle_publish',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');
  perform public.dblink_exec('lifecycle_archive', 'set role authenticated');
  perform public.dblink_exec('lifecycle_archive',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');

  perform public.dblink_exec('lifecycle_publish', 'begin');
  select result.lifecycle into published
  from public.dblink('lifecycle_publish',
    $q$select public.admin_question_lifecycle(
      '66666666-6666-4666-8666-666666666662', 'publish')$q$
  ) as result(lifecycle jsonb);

  perform public.dblink_send_query('lifecycle_archive',
    $q$select public.admin_question_lifecycle(
      '66666666-6666-4666-8666-666666666662', 'archive')$q$);
  for i in 1..100 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    select exists (
      select 1 from pg_catalog.pg_stat_activity
      where application_name = 'catalyst_lifecycle_archive'
        and wait_event_type = 'Lock'
    ) into waiting;
    exit when waiting;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if not waiting then raise exception 'Concurrent archive did not wait for the publish row lock'; end if;

  perform public.dblink_exec('lifecycle_publish', 'commit');
  select result.lifecycle into archived
  from public.dblink_get_result('lifecycle_archive') as result(lifecycle jsonb);
  perform result.value
  from public.dblink_get_result('lifecycle_archive') as result(value text);

  if published->>'status' is distinct from 'PUBLISHED'
    or archived->>'status' is distinct from 'ARCHIVED'
    or (select status from public.questions where id = '66666666-6666-4666-8666-666666666662')
      is distinct from 'ARCHIVED' then
    raise exception 'Concurrent lifecycle requests did not serialize as publish then archive';
  end if;

  perform public.dblink_disconnect('lifecycle_publish');
  perform public.dblink_disconnect('lifecycle_archive');
end;
$$;

do $$
declare
  v_section uuid;
  v_topic uuid;
  v_save_query text;
  v_publish_query text;
  v_saved_id uuid;
  v_published jsonb;
  v_waiting boolean := false;
  v_i integer;
  v_status text;
  v_title text;
  v_question_text text;
  v_answer text;
begin
  select s.id, t.id into v_section, v_topic
  from public.sections as s
  join public.topics as t on t.section_id = s.id and t.slug = 'arithmetic' and t.parent_id is null
  where s.slug = 'qa';

  perform public.dblink_connect('lifecycle_author',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_author');
  perform public.dblink_connect('lifecycle_edit_publish',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_edit_publish');
  perform public.dblink_exec('lifecycle_author', 'set role authenticated');
  perform public.dblink_exec('lifecycle_author',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');
  perform public.dblink_exec('lifecycle_edit_publish', 'set role authenticated');
  perform public.dblink_exec('lifecycle_edit_publish',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');

  perform public.dblink_exec('lifecycle_author', 'begin');
  v_save_query := pg_catalog.format(
    'select public.save_admin_question(%L::jsonb)',
    pg_catalog.jsonb_build_object(
      'id', '66666666-6666-4666-8666-666666666663',
      'section_id', v_section,
      'topic_id', v_topic,
      'title', 'Committed editor version',
      'question_text', 'The complete editor transaction.',
      'question_type', 'TITA',
      'difficulty', 'MEDIUM',
      'correct_answer', '7',
      'explanation', 'Committed explanation.',
      'solution_steps', pg_catalog.jsonb_build_array('First step', 'Second step')
    )::text
  );
  select result.question_id into v_saved_id
  from public.dblink('lifecycle_author', v_save_query) as result(question_id uuid);
  if v_saved_id is distinct from '66666666-6666-4666-8666-666666666663'::uuid then
    raise exception 'Authoring RPC did not update its fixture';
  end if;

  v_publish_query := pg_catalog.format(
    'select public.admin_question_lifecycle(%L::uuid, %L)',
    '66666666-6666-4666-8666-666666666663', 'publish'
  );
  perform public.dblink_send_query('lifecycle_edit_publish', v_publish_query);
  for v_i in 1..100 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    select exists (
      select 1 from pg_catalog.pg_stat_activity
      where application_name = 'catalyst_lifecycle_edit_publish'
        and wait_event_type = 'Lock'
    ) into v_waiting;
    exit when v_waiting;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if not v_waiting then raise exception 'Publishing did not wait for the in-flight question edit'; end if;

  perform public.dblink_exec('lifecycle_author', 'commit');
  select result.lifecycle into v_published
  from public.dblink_get_result('lifecycle_edit_publish') as result(lifecycle jsonb);
  perform result.value
  from public.dblink_get_result('lifecycle_edit_publish') as result(value text);

  select q.status, q.title, q.question_text, a.correct_answer
  into v_status, v_title, v_question_text, v_answer
  from public.questions as q
  join public.question_answers as a on a.question_id = q.id
  where q.id = '66666666-6666-4666-8666-666666666663';
  if v_published->>'status' is distinct from 'PUBLISHED'
    or v_status is distinct from 'PUBLISHED'
    or v_title is distinct from 'Committed editor version'
    or v_question_text is distinct from 'The complete editor transaction.'
    or v_answer is distinct from '7' then
    raise exception 'Publishing did not validate and publish the complete committed edit';
  end if;
  perform public.dblink_disconnect('lifecycle_author');
  perform public.dblink_disconnect('lifecycle_edit_publish');
end;
$$;

do $$
declare
  v_section uuid;
  v_set_edit_query text;
  v_publish_query text;
  v_published jsonb;
  v_waiting boolean := false;
  v_i integer;
  v_status text;
  v_dataset jsonb;
begin
  select id into v_section from public.sections where slug = 'dilr';
  perform public.dblink_connect('lifecycle_set_author',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_set_author');
  perform public.dblink_connect('lifecycle_set_publish',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_set_publish');
  perform public.dblink_exec('lifecycle_set_author', 'set role authenticated');
  perform public.dblink_exec('lifecycle_set_author',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');
  perform public.dblink_exec('lifecycle_set_publish', 'set role authenticated');
  perform public.dblink_exec('lifecycle_set_publish',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');

  perform public.dblink_exec('lifecycle_set_author', 'begin');
  v_set_edit_query := pg_catalog.format(
    'select public.save_admin_question_set(%L::jsonb)',
    pg_catalog.jsonb_build_object(
      'id', '66666666-6666-4666-8666-666666666664',
      'section_id', v_section,
      'title', 'Committed shared set version',
      'difficulty', 'MEDIUM',
      'dataset', '{"columns":["Value"],"rows":[[42]]}'::jsonb
    )::text
  );
  perform result.set_id
  from public.dblink('lifecycle_set_author', v_set_edit_query) as result(set_id uuid);

  v_publish_query := pg_catalog.format(
    'select public.admin_question_lifecycle(%L::uuid, %L)',
    '66666666-6666-4666-8666-666666666665', 'publish'
  );
  perform public.dblink_send_query('lifecycle_set_publish', v_publish_query);
  for v_i in 1..100 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    select exists (
      select 1 from pg_catalog.pg_stat_activity
      where application_name = 'catalyst_lifecycle_set_publish'
        and wait_event_type = 'Lock'
    ) into v_waiting;
    exit when v_waiting;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if not v_waiting then raise exception 'Publishing did not wait for the in-flight question-set edit'; end if;

  perform public.dblink_exec('lifecycle_set_author', 'commit');
  select result.lifecycle into v_published
  from public.dblink_get_result('lifecycle_set_publish') as result(lifecycle jsonb);
  perform result.value
  from public.dblink_get_result('lifecycle_set_publish') as result(value text);

  select q.status, qs.dataset into v_status, v_dataset
  from public.questions as q
  join public.question_sets as qs on qs.id = q.question_set_id
  where q.id = '66666666-6666-4666-8666-666666666665';
  if v_published->>'status' is distinct from 'PUBLISHED'
    or v_status is distinct from 'PUBLISHED'
    or v_dataset is distinct from '{"columns":["Value"],"rows":[[42]]}'::jsonb then
    raise exception 'Publishing did not validate the complete committed question-set edit';
  end if;
  perform public.dblink_disconnect('lifecycle_set_author');
  perform public.dblink_disconnect('lifecycle_set_publish');
end;
$$;

do $$
declare
  v_section uuid;
  v_topic uuid;
  v_set_edit_query text;
  v_question_edit_query text;
  v_edited_set uuid;
  v_edited_question uuid;
  v_waiting boolean := false;
  v_i integer;
begin
  select s.id, t.id into v_section, v_topic
  from public.sections as s
  join public.topics as t on t.section_id = s.id and t.slug = 'tables' and t.parent_id is null
  where s.slug = 'dilr';

  perform public.dblink_connect('lifecycle_set_reassign_author',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_set_reassign_author');
  perform public.dblink_connect('lifecycle_set_reassign_question',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_set_reassign_question');
  perform public.dblink_exec('lifecycle_set_reassign_author', 'set role authenticated');
  perform public.dblink_exec('lifecycle_set_reassign_author',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');
  perform public.dblink_exec('lifecycle_set_reassign_question', 'set role authenticated');
  perform public.dblink_exec('lifecycle_set_reassign_question',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');

  perform public.dblink_exec('lifecycle_set_reassign_author', 'begin');
  v_set_edit_query := pg_catalog.format(
    'select public.save_admin_question_set(%L::jsonb)',
    pg_catalog.jsonb_build_object(
      'id', '66666666-6666-4666-8666-666666666668',
      'section_id', v_section,
      'title', 'Committed reassignment set edit',
      'difficulty', 'MEDIUM',
      'dataset', '{"columns":["Concurrent"],"rows":[[99]]}'::jsonb
    )::text
  );
  select result.set_id into v_edited_set
  from public.dblink('lifecycle_set_reassign_author', v_set_edit_query)
    as result(set_id uuid);

  v_question_edit_query := pg_catalog.format(
    'select public.save_admin_question(%L::jsonb)',
    pg_catalog.jsonb_build_object(
      'id', '66666666-6666-4666-8666-666666666671',
      'section_id', v_section,
      'topic_id', v_topic,
      'question_set_id', '66666666-6666-4666-8666-666666666664',
      'title', 'Committed reassignment question edit',
      'question_text', 'Use the shared dataset.',
      'question_type', 'TITA',
      'difficulty', 'MEDIUM',
      'correct_answer', '6'
    )::text
  );
  if public.dblink_send_query('lifecycle_set_reassign_question', v_question_edit_query) <> 1 then
    raise exception 'Could not start question reassignment during question-set editing';
  end if;

  for v_i in 1..100 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    select exists (
      select 1 from pg_catalog.pg_stat_activity
      where application_name = 'catalyst_lifecycle_set_reassign_question'
        and wait_event_type = 'Lock'
    ) into v_waiting;
    exit when v_waiting;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if not v_waiting then
    raise exception 'Question reassignment did not wait for the in-flight question-set edit';
  end if;

  perform public.dblink_exec('lifecycle_set_reassign_author', 'commit');
  select result.question_id into v_edited_question
  from public.dblink_get_result('lifecycle_set_reassign_question')
    as result(question_id uuid);
  perform result.value
  from public.dblink_get_result('lifecycle_set_reassign_question') as result(value text);

  if v_edited_set is distinct from '66666666-6666-4666-8666-666666666668'::uuid
    or v_edited_question is distinct from '66666666-6666-4666-8666-666666666671'::uuid
    or (select question_set_id from public.questions
      where id = '66666666-6666-4666-8666-666666666671')
      is distinct from '66666666-6666-4666-8666-666666666664'::uuid
    or (select dataset from public.question_sets
      where id = '66666666-6666-4666-8666-666666666668')
      is distinct from '{"columns":["Concurrent"],"rows":[[99]]}'::jsonb then
    raise exception 'Concurrent question-set editing and reassignment did not commit consistently';
  end if;

  perform public.dblink_disconnect('lifecycle_set_reassign_author');
  perform public.dblink_disconnect('lifecycle_set_reassign_question');
end;
$$;

do $$
declare
  first_result jsonb;
  second_result jsonb;
  waiting boolean := false;
  i integer;
begin
  perform public.dblink_connect('lifecycle_set_publish_a',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_set_publish_a');
  perform public.dblink_connect('lifecycle_set_publish_b',
    'host=127.0.0.1 port=' || pg_catalog.current_setting('port') || ' dbname='
      || pg_catalog.current_database() || ' user=' || current_user
      || ' application_name=catalyst_lifecycle_set_publish_b');
  perform public.dblink_exec('lifecycle_set_publish_a', 'set role authenticated');
  perform public.dblink_exec('lifecycle_set_publish_a',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');
  perform public.dblink_exec('lifecycle_set_publish_b', 'set role authenticated');
  perform public.dblink_exec('lifecycle_set_publish_b',
    'set "request.jwt.claim.sub" = ''66666666-6666-4666-8666-666666666661''');

  perform public.dblink_exec('lifecycle_set_publish_a', 'begin');
  select result.lifecycle into first_result
  from public.dblink('lifecycle_set_publish_a',
    $q$select public.admin_question_lifecycle(
      '66666666-6666-4666-8666-666666666666', 'publish')$q$
  ) as result(lifecycle jsonb);
  perform public.dblink_send_query('lifecycle_set_publish_b',
    $q$select public.admin_question_lifecycle(
      '66666666-6666-4666-8666-666666666667', 'publish')$q$);

  for i in 1..100 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    select exists (
      select 1 from pg_catalog.pg_stat_activity
      where application_name = 'catalyst_lifecycle_set_publish_b'
        and wait_event_type = 'Lock'
    ) into waiting;
    exit when waiting;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if not waiting then raise exception 'Same-set publication did not serialize on the set lock'; end if;

  perform public.dblink_exec('lifecycle_set_publish_a', 'commit');
  select result.lifecycle into second_result
  from public.dblink_get_result('lifecycle_set_publish_b') as result(lifecycle jsonb);
  perform result.value
  from public.dblink_get_result('lifecycle_set_publish_b') as result(value text);

  if first_result->>'status' is distinct from 'PUBLISHED'
    or second_result->>'status' is distinct from 'PUBLISHED'
    or (select count(*) from public.questions
      where id in ('66666666-6666-4666-8666-666666666666', '66666666-6666-4666-8666-666666666667')
        and status = 'PUBLISHED') <> 2 then
    raise exception 'Concurrent publications in one question set did not both complete safely';
  end if;
  perform public.dblink_disconnect('lifecycle_set_publish_a');
  perform public.dblink_disconnect('lifecycle_set_publish_b');
end;
$$;

delete from public.questions where id in (
  '66666666-6666-4666-8666-666666666662',
  '66666666-6666-4666-8666-666666666663',
  '66666666-6666-4666-8666-666666666665',
  '66666666-6666-4666-8666-666666666666',
  '66666666-6666-4666-8666-666666666667',
  '66666666-6666-4666-8666-666666666671',
  '66666666-6666-4666-8666-666666666672',
  '66666666-6666-4666-8666-666666666675'
);
delete from public.topics where id = '66666666-6666-4666-8666-666666666674';
delete from public.topics where id = '66666666-6666-4666-8666-666666666673';
delete from public.question_sets
where id in ('66666666-6666-4666-8666-666666666664', '66666666-6666-4666-8666-666666666668');
delete from auth.users where id = '66666666-6666-4666-8666-666666666661';
select 'Concurrent lifecycle transitions and question/set authoring serialized' as result;
