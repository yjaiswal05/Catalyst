begin;

alter table public.profiles
  add column role text not null default 'STUDENT'
  constraint profiles_role_check check (role in ('STUDENT', 'ADMIN'));

revoke update on public.profiles from authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;

create schema catalyst_private;
revoke all on schema catalyst_private from public, anon, authenticated;
grant usage on schema catalyst_private to authenticated;

create function catalyst_private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'ADMIN'
  );
$$;
revoke all on function catalyst_private.is_admin() from public, anon, authenticated;
grant execute on function catalyst_private.is_admin() to authenticated;

create table public.sections (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (btrim(name) <> ''),
  slug text not null unique check (btrim(slug) <> ''),
  description text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.sections (id) on delete restrict,
  parent_id uuid,
  name text not null check (btrim(name) <> ''),
  slug text not null check (btrim(slug) <> ''),
  description text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint topics_id_section_key unique (id, section_id),
  constraint topics_section_parent_slug_key unique nulls not distinct (section_id, parent_id, slug),
  constraint topics_parent_section_fkey foreign key (parent_id, section_id)
    references public.topics (id, section_id) on delete restrict,
  constraint topics_not_own_parent check (id <> parent_id)
);

create index topics_section_parent_order_idx
  on public.topics (section_id, parent_id, display_order, id);
create index topics_parent_idx on public.topics (parent_id);

create function catalyst_private.check_topic_hierarchy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ancestor_id uuid := new.parent_id;
  ancestor_parent uuid;
  ancestor_section uuid;
  visited uuid[] := array[]::uuid[];
begin
  while ancestor_id is not null loop
    if ancestor_id = new.id or ancestor_id = any (visited) then
      raise exception 'Topic hierarchy cannot contain a cycle'
        using errcode = '23514';
    end if;
    visited := array_append(visited, ancestor_id);
    select parent_id, section_id into ancestor_parent, ancestor_section
    from public.topics where id = ancestor_id for update;
    if not found then
      raise exception 'Parent topic does not exist' using errcode = '23503';
    end if;
    if ancestor_section <> new.section_id then
      raise exception 'Parent topic must belong to the same section'
        using errcode = '23514';
    end if;
    ancestor_id := ancestor_parent;
  end loop;
  return new;
end;
$$;
revoke all on function catalyst_private.check_topic_hierarchy() from public, anon, authenticated;

create trigger topics_check_hierarchy
  before insert or update of parent_id, section_id on public.topics
  for each row execute function catalyst_private.check_topic_hierarchy();

create table public.question_sets (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.sections (id) on delete restrict,
  title text not null check (btrim(title) <> ''),
  instructions text,
  passage_content text,
  dataset jsonb check (dataset is null or jsonb_typeof(dataset) in ('object', 'array')),
  difficulty text not null check (difficulty in ('EASY', 'MEDIUM', 'HARD')),
  source_name text,
  source_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint question_sets_id_section_key unique (id, section_id)
);

create index question_sets_section_idx on public.question_sets (section_id, id);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.sections (id) on delete restrict,
  topic_id uuid not null,
  question_set_id uuid,
  title text,
  question_text text not null check (btrim(question_text) <> ''),
  question_type text not null check (question_type in ('MCQ', 'TITA')),
  difficulty text not null check (difficulty in ('EASY', 'MEDIUM', 'HARD')),
  estimated_time_seconds integer check (estimated_time_seconds > 0),
  source_name text,
  source_reference text,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  display_order integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint questions_topic_section_fkey foreign key (topic_id, section_id)
    references public.topics (id, section_id) on delete restrict,
  constraint questions_set_section_fkey foreign key (question_set_id, section_id)
    references public.question_sets (id, section_id) on delete restrict
);

create index questions_section_status_page_idx
  on public.questions (section_id, status, created_at desc, id desc);
create index questions_topic_status_page_idx
  on public.questions (topic_id, status, created_at desc, id desc);
create index questions_filter_page_idx
  on public.questions (status, difficulty, question_type, created_at desc, id desc);
create index questions_set_order_idx
  on public.questions (question_set_id, display_order, id);
create index questions_created_by_idx on public.questions (created_by);

create table public.question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  option_label text not null check (btrim(option_label) <> ''),
  option_text text not null check (btrim(option_text) <> ''),
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint question_options_question_label_key unique (question_id, option_label),
  constraint question_options_question_id_key unique (question_id, id)
);

create index question_options_question_order_idx
  on public.question_options (question_id, display_order, id);

create table public.question_answers (
  question_id uuid primary key references public.questions (id) on delete cascade,
  correct_option_id uuid,
  correct_answer text,
  explanation text,
  solution_steps jsonb check (
    solution_steps is null or jsonb_typeof(solution_steps) in ('object', 'array')
  ),
  updated_at timestamptz not null default now(),
  constraint question_answers_option_question_fkey
    foreign key (question_id, correct_option_id)
    references public.question_options (question_id, id)
    on delete no action deferrable initially deferred,
  constraint question_answers_format_check check (
    (correct_option_id is not null and correct_answer is null)
    or (
      correct_option_id is null and correct_answer is not null
      and correct_answer ~ '^[+-]?([0-9]+([.][0-9]+)?|[.][0-9]+)$'
    )
  )
);

create function catalyst_private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function catalyst_private.set_updated_at() from public, anon, authenticated;

create trigger question_sets_set_updated_at before update on public.question_sets
  for each row execute function catalyst_private.set_updated_at();
create trigger questions_set_updated_at before update on public.questions
  for each row execute function catalyst_private.set_updated_at();
create trigger question_answers_set_updated_at before update on public.question_answers
  for each row execute function catalyst_private.set_updated_at();

create function catalyst_private.lock_option_or_answer_questions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_id uuid;
  new_id uuid;
begin
  if tg_op <> 'INSERT' then old_id := old.question_id; end if;
  if tg_op <> 'DELETE' then new_id := new.question_id; end if;
  perform id from public.questions
    where id = old_id or id = new_id
    order by id for update;
  update public.questions set updated_at = now()
    where id = old_id or id = new_id;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function catalyst_private.lock_option_or_answer_questions() from public, anon, authenticated;

create trigger question_options_lock_question
  before insert or update or delete on public.question_options
  for each row execute function catalyst_private.lock_option_or_answer_questions();
create trigger question_answers_lock_question
  before insert or update or delete on public.question_answers
  for each row execute function catalyst_private.lock_option_or_answer_questions();

create function catalyst_private.validate_question(question_uuid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  question_kind text;
  question_status text;
  option_count bigint;
  answer_option uuid;
  answer_text text;
  has_answer boolean;
begin
  select question_type, status into question_kind, question_status
  from public.questions where id = question_uuid;
  if not found then return; end if;

  select count(*) into option_count
  from public.question_options where question_id = question_uuid;
  select correct_option_id, correct_answer into answer_option, answer_text
  from public.question_answers where question_id = question_uuid;
  has_answer := found;

  if question_kind = 'TITA' and option_count <> 0 then
    raise exception 'TITA questions cannot have options' using errcode = '23514';
  end if;
  if has_answer and (
    (question_kind = 'MCQ' and (answer_option is null or answer_text is not null))
    or (question_kind = 'TITA' and (answer_option is not null or answer_text is null))
  ) then
    raise exception 'Answer format does not match question type' using errcode = '23514';
  end if;
  if question_status = 'PUBLISHED' then
    if not has_answer then
      raise exception 'Published questions require an answer' using errcode = '23514';
    end if;
    if question_kind = 'MCQ' and option_count not between 4 and 5 then
      raise exception 'Published MCQ questions require 4 or 5 options' using errcode = '23514';
    end if;
  end if;
end;
$$;
revoke all on function catalyst_private.validate_question(uuid) from public, anon, authenticated;

create function catalyst_private.check_question_consistency()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_id uuid;
  new_id uuid;
begin
  if tg_table_name = 'questions' then
    if tg_op <> 'INSERT' then old_id := old.id; end if;
    if tg_op <> 'DELETE' then new_id := new.id; end if;
  else
    if tg_op <> 'INSERT' then old_id := old.question_id; end if;
    if tg_op <> 'DELETE' then new_id := new.question_id; end if;
  end if;
  if old_id is not null then perform catalyst_private.validate_question(old_id); end if;
  if new_id is not null and new_id is distinct from old_id then
    perform catalyst_private.validate_question(new_id);
  end if;
  return null;
end;
$$;
revoke all on function catalyst_private.check_question_consistency() from public, anon, authenticated;

create constraint trigger questions_consistency
  after insert or update or delete on public.questions
  deferrable initially deferred for each row
  execute function catalyst_private.check_question_consistency();
create constraint trigger question_options_consistency
  after insert or update or delete on public.question_options
  deferrable initially deferred for each row
  execute function catalyst_private.check_question_consistency();
create constraint trigger question_answers_consistency
  after insert or update or delete on public.question_answers
  deferrable initially deferred for each row
  execute function catalyst_private.check_question_consistency();

alter table public.sections enable row level security;
alter table public.topics enable row level security;
alter table public.question_sets enable row level security;
alter table public.questions enable row level security;
alter table public.question_options enable row level security;
alter table public.question_answers enable row level security;

revoke all on public.sections, public.topics, public.question_sets, public.questions,
  public.question_options, public.question_answers from public, anon, authenticated;
grant select, insert, update, delete on public.sections, public.topics,
  public.question_sets, public.questions, public.question_options,
  public.question_answers to authenticated;

create policy sections_read_active on public.sections for select to authenticated
  using (is_active);
create policy topics_read_active on public.topics for select to authenticated
  using (is_active and exists (
    select 1 from public.sections where id = topics.section_id and is_active
  ));
create policy questions_read_published on public.questions for select to authenticated
  using (status = 'PUBLISHED' and exists (
    select 1 from public.topics
    where id = questions.topic_id and section_id = questions.section_id and is_active
  ));
create policy question_sets_read_published on public.question_sets for select to authenticated
  using (exists (
    select 1 from public.questions
    where question_set_id = question_sets.id and status = 'PUBLISHED'
  ));
create policy question_options_read_published on public.question_options for select to authenticated
  using (exists (
    select 1 from public.questions
    where id = question_options.question_id and status = 'PUBLISHED'
  ));

create policy sections_admin on public.sections for all to authenticated
  using ((select catalyst_private.is_admin()))
  with check ((select catalyst_private.is_admin()));
create policy topics_admin on public.topics for all to authenticated
  using ((select catalyst_private.is_admin()))
  with check ((select catalyst_private.is_admin()));
create policy question_sets_admin on public.question_sets for all to authenticated
  using ((select catalyst_private.is_admin()))
  with check ((select catalyst_private.is_admin()));
create policy questions_admin on public.questions for all to authenticated
  using ((select catalyst_private.is_admin()))
  with check ((select catalyst_private.is_admin()));
create policy question_options_admin on public.question_options for all to authenticated
  using ((select catalyst_private.is_admin()))
  with check ((select catalyst_private.is_admin()));
create policy question_answers_admin on public.question_answers for all to authenticated
  using ((select catalyst_private.is_admin()))
  with check ((select catalyst_private.is_admin()));

insert into public.sections (name, slug, display_order) values
  ('VARC', 'varc', 1), ('DILR', 'dilr', 2), ('QA', 'qa', 3)
on conflict (slug) do nothing;

insert into public.topics (section_id, name, slug, display_order)
select sections.id, seed.name, seed.slug, seed.display_order
from (values
  ('varc', 'Reading Comprehension', 'reading-comprehension', 1),
  ('varc', 'Para Jumbles', 'para-jumbles', 2),
  ('varc', 'Para Summary', 'para-summary', 3),
  ('varc', 'Odd Sentence', 'odd-sentence', 4),
  ('varc', 'Sentence Completion', 'sentence-completion', 5),
  ('dilr', 'Tables', 'tables', 1),
  ('dilr', 'Bar Graphs', 'bar-graphs', 2),
  ('dilr', 'Line Graphs', 'line-graphs', 3),
  ('dilr', 'Caselets', 'caselets', 4),
  ('dilr', 'Arrangements', 'arrangements', 5),
  ('dilr', 'Games and Tournaments', 'games-and-tournaments', 6),
  ('dilr', 'Routes and Networks', 'routes-and-networks', 7),
  ('qa', 'Arithmetic', 'arithmetic', 1),
  ('qa', 'Algebra', 'algebra', 2),
  ('qa', 'Geometry', 'geometry', 3),
  ('qa', 'Number System', 'number-system', 4),
  ('qa', 'Modern Mathematics', 'modern-mathematics', 5)
) as seed(section_slug, name, slug, display_order)
join public.sections on sections.slug = seed.section_slug
on conflict on constraint topics_section_parent_slug_key do nothing;

insert into public.topics (section_id, parent_id, name, slug, display_order)
select parent.section_id, parent.id, seed.name, seed.slug, seed.display_order
from (values
  ('arithmetic', 'Percentages', 'percentages', 1),
  ('arithmetic', 'Ratio and Proportion', 'ratio-and-proportion', 2),
  ('arithmetic', 'Profit and Loss', 'profit-and-loss', 3),
  ('arithmetic', 'Time and Work', 'time-and-work', 4),
  ('arithmetic', 'Time, Speed and Distance', 'time-speed-and-distance', 5),
  ('arithmetic', 'Averages and Mixtures', 'averages-and-mixtures', 6),
  ('arithmetic', 'Simple and Compound Interest', 'simple-and-compound-interest', 7),
  ('algebra', 'Linear Equations', 'linear-equations', 1),
  ('algebra', 'Quadratic Equations', 'quadratic-equations', 2),
  ('algebra', 'Inequalities', 'inequalities', 3),
  ('algebra', 'Functions', 'functions', 4),
  ('algebra', 'Sequences and Series', 'sequences-and-series', 5),
  ('geometry', 'Triangles', 'triangles', 1),
  ('geometry', 'Circles', 'circles', 2),
  ('geometry', 'Polygons', 'polygons', 3),
  ('geometry', 'Mensuration', 'mensuration', 4),
  ('geometry', 'Coordinate Geometry', 'coordinate-geometry', 5),
  ('number-system', 'Divisibility', 'divisibility', 1),
  ('number-system', 'Factors and Multiples', 'factors-and-multiples', 2),
  ('number-system', 'Remainders', 'remainders', 3),
  ('number-system', 'Number Properties', 'number-properties', 4),
  ('modern-mathematics', 'Permutations and Combinations', 'permutations-and-combinations', 1),
  ('modern-mathematics', 'Probability', 'probability', 2),
  ('modern-mathematics', 'Set Theory', 'set-theory', 3)
) as seed(parent_slug, name, slug, display_order)
join public.sections as section on section.slug = 'qa'
join public.topics as parent
  on parent.section_id = section.id and parent.parent_id is null and parent.slug = seed.parent_slug
on conflict on constraint topics_section_parent_slug_key do nothing;

commit;
