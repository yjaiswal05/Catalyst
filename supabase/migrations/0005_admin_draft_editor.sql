-- Draft authoring is atomic; existing read policies remain unchanged.
revoke insert, update, delete on public.questions, public.question_sets,
  public.question_options, public.question_answers from authenticated;

-- Serialize a set edit with trusted publication or reassignment of a question.
create function catalyst_private.lock_question_sets()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform s.id from public.question_sets as s
      where s.id = new.question_set_id for update;
  else
    -- Match the authoring RPC's explicit old/new set locks.
    perform s.id from public.question_sets as s
      where s.id = old.question_set_id or s.id = new.question_set_id
      order by s.id for update;
  end if;
  return new;
end;
$$;
revoke all on function catalyst_private.lock_question_sets() from public, anon, authenticated, service_role;

create trigger questions_lock_sets
  before insert or update of status, question_set_id on public.questions
  for each row execute function catalyst_private.lock_question_sets();

create function public.save_admin_question(p_data jsonb)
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

create function public.save_admin_question_set(p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_section uuid;
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  perform 1 from public.profiles where id = v_user and role = 'ADMIN' for share;
  if not found then raise exception 'Admin access required' using errcode = '42501'; end if;
  if pg_catalog.jsonb_typeof(p_data) <> 'object' then raise exception 'Invalid set' using errcode = '22023'; end if;
  v_id := nullif(p_data->>'id', '')::uuid;
  v_section := nullif(p_data->>'section_id', '')::uuid;
  if not exists (
    select 1 from public.sections where id = v_section and is_active
      and slug in ('varc', 'dilr', 'qa')
  )
    or coalesce(pg_catalog.btrim(p_data->>'title'), '') = ''
    or coalesce(p_data->>'difficulty', '') not in ('EASY', 'MEDIUM', 'HARD')
    or (p_data->'dataset' is not null and p_data->'dataset' <> 'null'::jsonb
      and pg_catalog.jsonb_typeof(p_data->'dataset') not in ('array', 'object')) then
    raise exception 'Invalid set fields' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.question_sets (section_id, title, instructions, passage_content, dataset, difficulty)
    values (v_section, pg_catalog.btrim(p_data->>'title'), nullif(p_data->>'instructions', ''),
      nullif(p_data->>'passage_content', ''), nullif(p_data->'dataset', 'null'::jsonb), p_data->>'difficulty')
    returning id into v_id;
  else
    perform 1 from public.question_sets where id = v_id for update;
    if not found or exists (select 1 from public.questions where question_set_id = v_id and status <> 'DRAFT') then
      raise exception 'Only draft-only sets can be edited' using errcode = '22023';
    end if;
    if exists (select 1 from public.questions where question_set_id = v_id and section_id <> v_section) then
      raise exception 'Set section does not match its questions' using errcode = '22023';
    end if;
    update public.question_sets set section_id = v_section, title = pg_catalog.btrim(p_data->>'title'),
      instructions = nullif(p_data->>'instructions', ''), passage_content = nullif(p_data->>'passage_content', ''),
      dataset = nullif(p_data->'dataset', 'null'::jsonb), difficulty = p_data->>'difficulty' where id = v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.save_admin_question_set(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.save_admin_question_set(jsonb) to authenticated;
