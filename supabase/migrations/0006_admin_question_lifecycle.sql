begin;

create or replace function public.save_admin_question(p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_section uuid;
  v_topic uuid;
  v_set uuid;
  v_old_set uuid;
  v_kind text := p_data->>'question_type';
  v_difficulty text := p_data->>'difficulty';
  v_option jsonb;
  v_option_id uuid;
  v_correct_id uuid;
  v_ids uuid[] := '{}';
  v_labels text[] := '{}';
  v_index integer := 0;
  v_prefix text;
  v_status text;
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  perform 1 from public.profiles where id = v_user and role = 'ADMIN' for share;
  if not found then raise exception 'Admin access required' using errcode = '42501'; end if;
  if pg_catalog.jsonb_typeof(p_data) <> 'object' then
    raise exception 'Invalid question' using errcode = '22023';
  end if;
  v_id := nullif(p_data->>'id', '')::uuid;
  v_section := nullif(p_data->>'section_id', '')::uuid;
  v_topic := nullif(p_data->>'topic_id', '')::uuid;
  v_set := nullif(p_data->>'question_set_id', '')::uuid;
  if v_section is null or v_topic is null or coalesce(pg_catalog.btrim(p_data->>'title'), '') = ''
    or coalesce(pg_catalog.btrim(p_data->>'question_text'), '') = ''
    or v_kind not in ('MCQ', 'TITA') or v_kind is null
    or v_difficulty not in ('EASY', 'MEDIUM', 'HARD') or v_difficulty is null
    or (p_data->'solution_steps' is not null and p_data->'solution_steps' <> 'null'::jsonb
      and pg_catalog.jsonb_typeof(p_data->'solution_steps') not in ('array', 'object')) then
    raise exception 'Invalid question fields' using errcode = '22023';
  end if;
  if not exists (
    with recursive ancestors as (
      select t.id, t.parent_id, t.is_active, array[t.id] as path, false as has_cycle
      from public.topics as t
        join public.sections as s on s.id = t.section_id
        where t.id = v_topic and t.section_id = v_section and s.is_active
          and s.slug in ('varc', 'dilr', 'qa')
      union all
      select parent.id, parent.parent_id, parent.is_active,
        a.path || parent.id, parent.id = any(a.path)
      from public.topics as parent
        join ancestors as a on a.parent_id = parent.id
      where not a.has_cycle
    )
    select 1 from ancestors
    having pg_catalog.count(*) > 0
      and pg_catalog.bool_and(is_active)
      and pg_catalog.bool_and(not has_cycle)
  ) then raise exception 'Topic or section unavailable' using errcode = '22023'; end if;

  if v_id is not null then
    select status, question_set_id into v_status, v_old_set
    from public.questions where id = v_id for update;
    if not found or v_status <> 'DRAFT' then
      raise exception 'Only draft questions can be edited' using errcode = '22023';
    end if;
    if exists (select 1 from public.question_attempts where question_id = v_id) then
      raise exception 'Questions with attempts cannot be edited' using errcode = '22023';
    end if;
  end if;

  -- Match questions_lock_sets so its BEFORE-trigger locks are reentrant and ordered.
  if v_old_set is not null or v_set is not null then
    perform qs.id
    from public.question_sets as qs
    where qs.id = v_old_set or qs.id = v_set
    order by qs.id
    for update;
  end if;
  if v_set is not null and not exists (
    select 1 from public.question_sets where id = v_set and section_id = v_section
  ) then
    raise exception 'Invalid question set' using errcode = '22023';
  end if;

  if v_kind = 'MCQ' then
    if pg_catalog.jsonb_typeof(p_data->'options') is distinct from 'array'
      or pg_catalog.jsonb_array_length(p_data->'options') <> 4
      or coalesce(p_data->>'correct_index', '') !~ '^[0-3]$' then
      raise exception 'MCQ requires four options and one correct option' using errcode = '22023';
    end if;
    for v_option in select value from pg_catalog.jsonb_array_elements(p_data->'options') loop
      if pg_catalog.jsonb_typeof(v_option) <> 'object'
        or coalesce(pg_catalog.btrim(v_option->>'label'), '') = ''
        or coalesce(pg_catalog.btrim(v_option->>'text'), '') = ''
        or pg_catalog.btrim(v_option->>'label') = any(v_labels) then
        raise exception 'Invalid or duplicate option' using errcode = '22023';
      end if;
      v_labels := pg_catalog.array_append(v_labels, pg_catalog.btrim(v_option->>'label'));
      v_option_id := nullif(v_option->>'id', '')::uuid;
      if v_option_id is not null and (v_id is null or v_option_id = any(v_ids) or not exists (
        select 1 from public.question_options where question_id = v_id and id = v_option_id
      )) then raise exception 'Invalid option ID' using errcode = '22023'; end if;
      if v_option_id is not null then v_ids := pg_catalog.array_append(v_ids, v_option_id); end if;
    end loop;
  elsif coalesce(p_data->>'correct_answer', '') !~ '^[+-]?([0-9]+([.][0-9]+)?|[.][0-9]+)$'
    or pg_catalog.length(p_data->>'correct_answer') > 128 then
    raise exception 'Invalid numeric answer' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.questions (section_id, topic_id, question_set_id, title, question_text, question_type, difficulty, created_by)
    values (v_section, v_topic, v_set, pg_catalog.btrim(p_data->>'title'), p_data->>'question_text', v_kind, v_difficulty, v_user)
    returning id into v_id;
  else
    update public.questions set section_id = v_section, topic_id = v_topic, question_set_id = v_set,
      title = pg_catalog.btrim(p_data->>'title'), question_text = p_data->>'question_text',
      question_type = v_kind, difficulty = v_difficulty where id = v_id;
  end if;
  delete from public.question_answers where question_id = v_id;
  delete from public.question_options where question_id = v_id and not (id = any(v_ids));
  if v_kind = 'MCQ' then
    loop
      v_prefix := '__edit_' || pg_catalog.gen_random_uuid()::text || '_';
      exit when not exists (select 1 from public.question_options where question_id = v_id and option_label like v_prefix || '%')
        and not exists (select 1 from pg_catalog.unnest(v_labels) as label where label like v_prefix || '%');
    end loop;
    update public.question_options set option_label = v_prefix || id::text where question_id = v_id;
    for v_option in select value from pg_catalog.jsonb_array_elements(p_data->'options') loop
      v_option_id := nullif(v_option->>'id', '')::uuid;
      if v_option_id is null then
        insert into public.question_options (question_id, option_label, option_text, display_order)
        values (v_id, pg_catalog.btrim(v_option->>'label'), v_option->>'text', v_index)
        returning id into v_option_id;
      else
        update public.question_options set option_label = pg_catalog.btrim(v_option->>'label'),
          option_text = v_option->>'text', display_order = v_index where id = v_option_id and question_id = v_id;
      end if;
      if v_index = (p_data->>'correct_index')::integer then v_correct_id := v_option_id; end if;
      v_index := v_index + 1;
    end loop;
  end if;
  insert into public.question_answers (question_id, correct_option_id, correct_answer, explanation, solution_steps)
  values (v_id, v_correct_id, case when v_kind = 'TITA' then p_data->>'correct_answer' else null end,
    nullif(p_data->>'explanation', ''), nullif(p_data->'solution_steps', 'null'::jsonb));
  return v_id;
end;
$$;
revoke all on function public.save_admin_question(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.save_admin_question(jsonb) to authenticated;

create function catalyst_private.question_set_dataset_is_valid(p_dataset jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_kind text;
  v_columns jsonb;
  v_rows jsonb;
  v_row jsonb;
  v_value jsonb;
  v_column_name text;
  v_column_names text[] := array[]::text[];
  v_column_count integer;
begin
  if p_dataset is null then
    return true;
  end if;

  v_kind := pg_catalog.jsonb_typeof(p_dataset);
  if v_kind is distinct from 'object' then
    return false;
  end if;

  if not (p_dataset ? 'columns') or not (p_dataset ? 'rows') then
    return false;
  end if;
  v_columns := p_dataset->'columns';
  v_rows := p_dataset->'rows';
  if pg_catalog.jsonb_typeof(v_columns) is distinct from 'array'
    or pg_catalog.jsonb_typeof(v_rows) is distinct from 'array' then
    return false;
  end if;
  if pg_catalog.jsonb_array_length(v_columns) = 0 then
    return false;
  end if;

  v_column_count := pg_catalog.jsonb_array_length(v_columns);
  for v_value in
    select column_item.value
    from pg_catalog.jsonb_array_elements(v_columns) as column_item(value)
  loop
    if pg_catalog.jsonb_typeof(v_value) is distinct from 'string' then
      return false;
    end if;
    v_column_name := pg_catalog.btrim(v_value #>> '{}');
    if v_column_name = '' or v_column_name = any(v_column_names) then
      return false;
    end if;
    v_column_names := pg_catalog.array_append(v_column_names, v_column_name);
  end loop;

  for v_row in
    select row_item.value
    from pg_catalog.jsonb_array_elements(v_rows) as row_item(value)
  loop
    if pg_catalog.jsonb_typeof(v_row) is distinct from 'array' then
      return false;
    end if;
    if pg_catalog.jsonb_array_length(v_row) <> v_column_count then
      return false;
    end if;
    for v_value in
      select cell.value
      from pg_catalog.jsonb_array_elements(v_row) as cell(value)
    loop
      if pg_catalog.jsonb_typeof(v_value) not in ('null', 'string', 'number', 'boolean') then
        return false;
      end if;
    end loop;
  end loop;

  return true;
end;
$$;
revoke all on function catalyst_private.question_set_dataset_is_valid(jsonb)
  from public, anon, authenticated, service_role;

create function catalyst_private.question_publication_errors(p_question_id uuid)
returns text[]
language plpgsql
set search_path = ''
as $$
declare
  v_question public.questions%rowtype;
  v_answer public.question_answers%rowtype;
  v_section_active boolean;
  v_section_slug text;
  v_set_section uuid;
  v_topic_count bigint;
  v_topic_chain_active boolean;
  v_topic_cycle boolean;
  v_option_count bigint;
  v_distinct_labels bigint;
  v_distinct_texts bigint;
  v_invalid_options bigint;
  v_has_answer boolean;
  v_dataset jsonb;
  v_passage_content text;
  v_set_section_slug text;
  v_errors text[] := array[]::text[];
begin
  select q.* into v_question
  from public.questions as q
  where q.id = p_question_id;
  if not found then
    return array['Question no longer exists.'];
  end if;

  if coalesce(pg_catalog.btrim(v_question.title), '') = '' then
    v_errors := pg_catalog.array_append(v_errors, 'Question title is required.');
  end if;
  if coalesce(pg_catalog.btrim(v_question.question_text), '') = '' then
    v_errors := pg_catalog.array_append(v_errors, 'Question text is required.');
  end if;
  if v_question.question_type is distinct from 'MCQ'
    and v_question.question_type is distinct from 'TITA' then
    v_errors := pg_catalog.array_append(v_errors, 'Question type must be MCQ or TITA.');
  end if;
  if v_question.difficulty is distinct from 'EASY'
    and v_question.difficulty is distinct from 'MEDIUM'
    and v_question.difficulty is distinct from 'HARD' then
    v_errors := pg_catalog.array_append(v_errors, 'Difficulty is invalid.');
  end if;

  select s.slug, s.is_active and s.slug in ('varc', 'dilr', 'qa')
  into v_section_slug, v_section_active
  from public.sections as s
  where s.id = v_question.section_id;
  if v_section_active is distinct from true then
    v_errors := pg_catalog.array_append(v_errors, 'Section is unavailable or inactive.');
  end if;
  if v_section_slug = 'varc' and v_question.question_set_id is null then
    v_errors := pg_catalog.array_append(v_errors, 'VARC questions require a question set containing non-empty passage content.');
  elsif v_section_slug = 'dilr' and v_question.question_set_id is null then
    v_errors := pg_catalog.array_append(v_errors, 'DILR questions require a question set containing a valid dataset.');
  end if;

  with recursive topic_chain(id, parent_id, section_id, is_active, path, cycle) as (
    select t.id, t.parent_id, t.section_id, t.is_active, array[t.id], false
    from public.topics as t
    where t.id = v_question.topic_id
    union all
    select parent.id, parent.parent_id, parent.section_id, parent.is_active,
      child.path || parent.id, parent.id = any(child.path)
    from public.topics as parent
    join topic_chain as child on child.parent_id = parent.id
    where not child.cycle
  )
  select pg_catalog.count(*),
    coalesce(pg_catalog.bool_and(c.section_id = v_question.section_id and c.is_active), false),
    coalesce(pg_catalog.bool_or(c.cycle), false)
  into v_topic_count, v_topic_chain_active, v_topic_cycle
  from topic_chain as c;
  if v_topic_cycle then
    v_errors := pg_catalog.array_append(v_errors, 'Topic ancestry contains a cycle.');
  end if;
  if v_topic_count = 0 or not v_topic_chain_active then
    v_errors := pg_catalog.array_append(v_errors, 'Topic or one of its ancestors is unavailable or inactive.');
  end if;

  if v_question.question_set_id is not null then
    select qs.section_id, qs.dataset, qs.passage_content, s.slug
    into v_set_section, v_dataset, v_passage_content, v_set_section_slug
    from public.question_sets as qs
    join public.sections as s on s.id = qs.section_id
    where qs.id = v_question.question_set_id;
    if not found then
      v_errors := pg_catalog.array_append(v_errors, 'Question set is missing or belongs to a different section.');
    else
      if v_set_section is distinct from v_question.section_id then
        v_errors := pg_catalog.array_append(v_errors, 'Question set is missing or belongs to a different section.');
      end if;
      if not catalyst_private.question_set_dataset_is_valid(v_dataset) then
        v_errors := pg_catalog.array_append(v_errors, 'Question set dataset must use the supported table structure.');
      end if;
      if v_set_section_slug = 'varc'
        and coalesce(pg_catalog.btrim(v_passage_content), '') = '' then
        v_errors := pg_catalog.array_append(v_errors, 'VARC question sets require non-empty passage content.');
      elsif v_set_section_slug = 'dilr'
        and v_dataset is null then
        v_errors := pg_catalog.array_append(v_errors, 'DILR question sets require a valid dataset.');
      elsif v_passage_content is not null
        and pg_catalog.btrim(v_passage_content) = '' then
        v_errors := pg_catalog.array_append(v_errors, 'Passage content must not be blank.');
      end if;
    end if;
  end if;

  select pg_catalog.count(*),
    pg_catalog.count(distinct pg_catalog.btrim(o.option_label)),
    pg_catalog.count(distinct pg_catalog.btrim(o.option_text)),
    pg_catalog.count(*) filter (
      where coalesce(pg_catalog.btrim(o.option_label), '') = ''
        or coalesce(pg_catalog.btrim(o.option_text), '') = ''
    )
  into v_option_count, v_distinct_labels, v_distinct_texts, v_invalid_options
  from public.question_options as o
  where o.question_id = p_question_id;

  select a.* into v_answer
  from public.question_answers as a
  where a.question_id = p_question_id;
  v_has_answer := found;

  if not v_has_answer then
    v_errors := pg_catalog.array_append(v_errors, 'An answer key is required.');
  elsif v_question.question_type = 'MCQ' then
    if v_option_count <> 4 then
      v_errors := pg_catalog.array_append(v_errors, 'MCQ questions require exactly four options.');
    end if;
    if v_distinct_labels <> v_option_count or v_distinct_texts <> v_option_count or v_invalid_options > 0 then
      v_errors := pg_catalog.array_append(v_errors, 'MCQ option labels and content must be non-empty and distinct.');
    end if;
    if v_answer.correct_option_id is null
      or v_answer.correct_answer is not null
      or not exists (
        select 1 from public.question_options as o
        where o.id = v_answer.correct_option_id and o.question_id = p_question_id
      ) then
      v_errors := pg_catalog.array_append(v_errors, 'Select one correct option belonging to this question.');
    end if;
  elsif v_question.question_type = 'TITA' then
    if v_option_count <> 0 then
      v_errors := pg_catalog.array_append(v_errors, 'TITA questions cannot contain answer options.');
    end if;
    if v_answer.correct_option_id is not null
      or v_answer.correct_answer is null
      or pg_catalog.length(v_answer.correct_answer) > 128
      or v_answer.correct_answer !~ '^[+-]?([0-9]+([.][0-9]+)?|[.][0-9]+)$' then
      v_errors := pg_catalog.array_append(v_errors, 'TITA answer must be a valid integer or decimal.');
    end if;
  end if;

  if v_has_answer and v_answer.solution_steps is not null
    and pg_catalog.jsonb_typeof(v_answer.solution_steps) not in ('object', 'array') then
    v_errors := pg_catalog.array_append(v_errors, 'Solution steps must be a JSON object or array.');
  end if;

  return v_errors;
end;
$$;
revoke all on function catalyst_private.question_publication_errors(uuid)
  from public, anon, authenticated, service_role;

create function public.admin_question_lifecycle(p_question_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_status text;
  v_section uuid;
  v_topic uuid;
  v_set uuid;
  v_topic_lock uuid;
  v_parent_topic uuid;
  v_seen_topics uuid[] := array[]::uuid[];
  v_target text;
  v_errors text[];
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  perform 1 from public.profiles as p
  where p.id = v_user and p.role = 'ADMIN'
  for share;
  if not found then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if p_question_id is null or p_action is null
    or p_action not in ('review', 'publish', 'archive', 'restore') then
    raise exception 'Invalid lifecycle request' using errcode = '22023';
  end if;

  select q.status, q.section_id, q.topic_id, q.question_set_id
  into v_status, v_section, v_topic, v_set
  from public.questions as q
  where q.id = p_question_id
  for update;
  if not found then
    raise exception 'Question no longer exists' using errcode = 'P0002';
  end if;

  perform s.id from public.sections as s
  where s.id = v_section
  for share;

  -- Match the hierarchy trigger's child-to-parent lock order and stop safely on cycles.
  v_topic_lock := v_topic;
  while v_topic_lock is not null loop
    exit when v_topic_lock = any(v_seen_topics);
    v_seen_topics := pg_catalog.array_append(v_seen_topics, v_topic_lock);
    begin
      select t.parent_id into v_parent_topic
      from public.topics as t
      where t.id = v_topic_lock
      for share nowait;
    exception when lock_not_available then
      raise exception 'Topic hierarchy is being updated; retry this lifecycle action'
        using errcode = '55P03';
    end;
    exit when not found;
    v_topic_lock := v_parent_topic;
  end loop;

  if v_set is not null then
    perform qs.id from public.question_sets as qs
    where qs.id = v_set
    for update;
  end if;

  if p_action = 'review' then
    v_errors := catalyst_private.question_publication_errors(p_question_id);
    return pg_catalog.jsonb_build_object(
      'status', v_status,
      'errors', pg_catalog.to_jsonb(v_errors)
    );
  end if;

  if p_action = 'publish' then
    if v_status <> 'DRAFT' then
      raise exception 'Only draft questions can be published' using errcode = '22023';
    end if;
    v_target := 'PUBLISHED';
  elsif p_action = 'archive' then
    if v_status <> 'PUBLISHED' then
      raise exception 'Only published questions can be archived' using errcode = '22023';
    end if;
    v_target := 'ARCHIVED';
  else
    if v_status <> 'ARCHIVED' then
      raise exception 'Only archived questions can be restored' using errcode = '22023';
    end if;
    v_target := 'PUBLISHED';
  end if;

  if p_action in ('publish', 'restore') then
    v_errors := catalyst_private.question_publication_errors(p_question_id);
    if pg_catalog.cardinality(v_errors) > 0 then
      return pg_catalog.jsonb_build_object(
        'status', v_status,
        'errors', pg_catalog.to_jsonb(v_errors)
      );
    end if;
  end if;

  update public.questions as q
  set status = v_target
  where q.id = p_question_id;

  return pg_catalog.jsonb_build_object(
    'status', v_target,
    'errors', '[]'::jsonb
  );
end;
$$;
revoke all on function public.admin_question_lifecycle(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_question_lifecycle(uuid, text)
  to authenticated;

commit;
