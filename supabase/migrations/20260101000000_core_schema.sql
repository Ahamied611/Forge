-- FORGE core schema.
--
-- Conventions
--  * Clients create row ids, so work done offline keeps its identity when it syncs.
--  * Every user table is keyed by (user_id, id). Foreign keys carry user_id too, so a row can
--    never point at another account's data.
--  * Nothing is hard-deleted by a client: deleted_at marks a row as removed. Only deleting the
--    account removes rows.
--  * Weights are kilograms, lengths centimetres, volumes millilitres. Clients convert for display.
--  * rev is a server-assigned change number. Clients pull "everything after rev N".

create table muscle_groups (id text primary key);
insert into muscle_groups values ('chest'),('back'),('shoulders'),('biceps'),('triceps'),('forearms'),('quads'),('hamstrings'),('glutes'),('calves'),('abs'),('full_body');
create table equipment_categories (id text primary key);
insert into equipment_categories values ('barbell'),('dumbbell'),('cable'),('machine'),('bodyweight'),('kettlebell'),('band'),('other');
create table load_conventions (id text primary key);
insert into load_conventions values ('barbell_total'),('dumbbell_per_hand'),('dumbbell_combined'),('machine_displayed'),('bodyweight'),('bodyweight_added'),('bodyweight_assisted');
create table meal_categories (id text primary key, position int not null);
insert into meal_categories values ('breakfast',0),('lunch',1),('dinner',2),('snacks',3);
create table food_sources (id text primary key, name text not null, url text);
insert into food_sources values ('open_food_facts','Open Food Facts','https://world.openfoodfacts.org'),('manual','Entered by you',null),('estimated','Estimated by you',null),('recipe','Your recipe',null);

create function valid_muscles(m text[]) returns boolean language sql immutable set search_path = '' as
$$ select m <@ array['chest','back','shoulders','biceps','triceps','forearms','quads','hamstrings','glutes','calves','abs','full_body'] $$;

-- Read-only catalogue. An exercise is copied into the user's own table on first use.
create table exercise_library (
  id uuid primary key, slug text not null unique, name text not null,
  muscle text not null references muscle_groups, secondary_muscles text[] not null check (valid_muscles(secondary_muscles)),
  equipment text not null references equipment_categories, movement text not null,
  load_convention text not null references load_conventions, tracking text not null check (tracking in ('reps','time')),
  aliases text[] not null, variation_of uuid references exercise_library deferrable initially deferred,
  rep_min int not null, rep_max int not null, rest_seconds int not null
);

-- Columns shared by every synchronised table.
create table _row (
  user_id uuid not null default auth.uid(), id uuid not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  deleted_at timestamptz, rev bigint not null default 0
);

-- Profile ----------------------------------------------------------------------------------------
create table profiles (like _row including defaults, primary key (user_id, id), unique (user_id),
  display_name text, birth_year int check (birth_year between 1900 and 2100), sex text check (sex in ('male','female')),
  height_cm numeric(6,2) check (height_cm between 50 and 280),
  activity_level text check (activity_level in ('sedentary','light','moderate','active')),
  objective text check (objective in ('fat_loss','muscle_gain','maintenance','recomposition')),
  nutrition_preferences text, experience text check (experience in ('beginner','intermediate','advanced')),
  training_days int check (training_days between 0 and 7), preferred_routine text,
  available_equipment text[] not null default '{}', current_exercises text, limitations text, onboarded_at timestamptz);

create table preferences (like _row including defaults, primary key (user_id, id), unique (user_id),
  weight_unit text not null default 'lb' check (weight_unit in ('lb','kg')),
  length_unit text not null default 'in' check (length_unit in ('in','cm')),
  theme text not null default 'dark' check (theme in ('dark','light')),
  include_warmups boolean not null default false,
  rest_sound boolean not null default true, rest_notifications boolean not null default false);

create table nutrition_goals (like _row including defaults, primary key (user_id, id),
  effective_from date not null, source text not null check (source in ('estimated','manual')),
  kcal numeric(7,1) not null check (kcal between 0 and 20000), protein_g numeric(6,1) not null check (protein_g >= 0),
  carbs_g numeric(6,1) not null check (carbs_g >= 0), fat_g numeric(6,1) not null check (fat_g >= 0),
  fiber_g numeric(6,1) check (fiber_g >= 0), water_ml int not null check (water_ml between 0 and 20000));

create table goals (like _row including defaults, primary key (user_id, id),
  kind text not null check (kind in ('body_weight','body_fat','measurement','workouts_per_week')),
  label text, start_value numeric(9,3), target_value numeric(9,3) not null check (target_value >= 0), target_date date, achieved_at timestamptz);

-- Exercises --------------------------------------------------------------------------------------
-- One row per exercise the user has used, customised or created, including its progression settings.
create table exercises (like _row including defaults, primary key (user_id, id),
  library_id uuid references exercise_library, name text not null check (length(trim(name)) between 1 and 120),
  muscle text not null references muscle_groups, secondary_muscles text[] not null default '{}' check (valid_muscles(secondary_muscles)),
  equipment text not null references equipment_categories, movement text not null default 'isolation',
  load_convention text not null references load_conventions, tracking text not null default 'reps' check (tracking in ('reps','time')),
  aliases text[] not null default '{}', variation_of uuid, notes text,
  is_favorite boolean not null default false, archived_at timestamptz,
  rep_min int check (rep_min between 1 and 100), rep_max int check (rep_max between 1 and 100),
  target_sets int check (target_sets between 1 and 20), increment_kg numeric(8,6) check (increment_kg > 0 and increment_kg <= 50),
  rest_seconds int check (rest_seconds between 0 and 3600), check (rep_min <= rep_max));

-- Programs ---------------------------------------------------------------------------------------
create table programs (like _row including defaults, primary key (user_id, id),
  name text not null check (length(trim(name)) between 1 and 120), description text, is_active boolean not null default false);
create table workout_templates (like _row including defaults, primary key (user_id, id),
  program_id uuid, name text not null check (length(trim(name)) between 1 and 120), position int not null default 0,
  weekday int check (weekday between 0 and 6), notes text,
  foreign key (user_id, program_id) references programs (user_id, id));
create table template_exercises (like _row including defaults, primary key (user_id, id),
  template_id uuid not null, exercise_id uuid not null, position int not null,
  target_sets int not null default 3 check (target_sets between 1 and 20),
  rep_min int check (rep_min between 1 and 100), rep_max int check (rep_max between 1 and 100),
  target_weight_kg numeric(10,6) check (target_weight_kg between 0 and 1500), rest_seconds int check (rest_seconds between 0 and 3600), notes text,
  check (rep_min <= rep_max),
  foreign key (user_id, template_id) references workout_templates (user_id, id),
  foreign key (user_id, exercise_id) references exercises (user_id, id));

-- Workouts: the permanent record -----------------------------------------------------------------
create table workouts (like _row including defaults, primary key (user_id, id),
  name text not null, template_id uuid, status text not null check (status in ('active','completed','discarded')),
  started_at timestamptz not null, ended_at timestamptz, local_date date not null, notes text,
  check (status <> 'completed' or ended_at is not null),
  foreign key (user_id, template_id) references workout_templates (user_id, id));
-- exercise_name, muscle and the rep targets are copies taken at the time, so later edits elsewhere cannot rewrite history.
create table workout_exercises (like _row including defaults, primary key (user_id, id),
  workout_id uuid not null, exercise_id uuid not null, exercise_name text not null,
  muscle text not null references muscle_groups, secondary_muscles text[] not null default '{}' check (valid_muscles(secondary_muscles)),
  position int not null, rest_seconds int check (rest_seconds between 0 and 3600), notes text,
  target_sets int, rep_min int, rep_max int, bodyweight_kg numeric(7,3) check (bodyweight_kg between 20 and 500),
  difficulty int check (difficulty between 1 and 5), discomfort int check (discomfort between 0 and 3), discomfort_note text,
  foreign key (user_id, workout_id) references workouts (user_id, id),
  foreign key (user_id, exercise_id) references exercises (user_id, id));
create table workout_sets (like _row including defaults, primary key (user_id, id),
  workout_exercise_id uuid not null, position int not null,
  set_type text not null check (set_type in ('working','warmup','drop','backoff','failure','custom')), custom_label text,
  load_convention text not null references load_conventions,
  weight_kg numeric(10,6) constraint weight_kg_range check (weight_kg between 0 and 1500),
  reps numeric constraint reps_whole check (reps between 0 and 1000 and reps = trunc(reps)),
  duration_seconds int check (duration_seconds between 0 and 86400),
  rpe numeric(3,1) check (rpe between 1 and 10), rir numeric(3,1) check (rir between 0 and 20),
  notes text, completed_at timestamptz,
  constraint completed_has_result check (completed_at is null or reps is not null or duration_seconds is not null),
  foreign key (user_id, workout_exercise_id) references workout_exercises (user_id, id));

-- Nutrition --------------------------------------------------------------------------------------
-- A null nutrient means "not stated by the source", never zero.
create table foods (like _row including defaults, primary key (user_id, id),
  name text not null check (length(trim(name)) between 1 and 300), brand text, barcode text check (barcode ~ '^[0-9]{8,14}$'),
  source text not null references food_sources, verification text not null check (verification in ('database','manual','estimated')),
  basis text not null check (basis in ('per_100g','per_100ml','per_serving')),
  kcal numeric(8,2) check (kcal >= 0), protein_g numeric(7,3) check (protein_g >= 0), carbs_g numeric(7,3) check (carbs_g >= 0),
  fat_g numeric(7,3) check (fat_g >= 0), sat_fat_g numeric(7,3) check (sat_fat_g >= 0), fiber_g numeric(7,3) check (fiber_g >= 0),
  serving_name text, serving_g numeric(8,2) check (serving_g > 0), serving_ml numeric(8,2) check (serving_ml > 0),
  ingredients text, source_url text, fetched_at timestamptz, database_values jsonb, is_favorite boolean not null default false);
create index foods_barcode on foods (user_id, barcode) where barcode is not null;
create table recipes (like _row including defaults, primary key (user_id, id),
  name text not null check (length(trim(name)) between 1 and 200), servings numeric(6,2) not null check (servings > 0), notes text, is_favorite boolean not null default false);
create table recipe_ingredients (like _row including defaults, primary key (user_id, id),
  recipe_id uuid not null, food_id uuid not null, position int not null,
  quantity numeric(9,3) not null check (quantity > 0), unit text not null check (unit in ('g','ml','serving')),
  foreign key (user_id, recipe_id) references recipes (user_id, id), foreign key (user_id, food_id) references foods (user_id, id));
-- Nutrition is copied onto the entry, so correcting a food later does not change past days.
create table diary_entries (like _row including defaults, primary key (user_id, id),
  local_date date not null, meal text not null references meal_categories, food_id uuid, recipe_id uuid,
  name text not null, brand text, source text not null references food_sources, verification text not null check (verification in ('database','manual','estimated')),
  quantity numeric(9,3) not null check (quantity > 0 and quantity <= 100000), unit text not null check (unit in ('g','ml','serving')),
  kcal numeric(9,2) check (kcal >= 0), protein_g numeric(8,3) check (protein_g >= 0), carbs_g numeric(8,3) check (carbs_g >= 0),
  fat_g numeric(8,3) check (fat_g >= 0), sat_fat_g numeric(8,3) check (sat_fat_g >= 0), fiber_g numeric(8,3) check (fiber_g >= 0), logged_at timestamptz not null,
  foreign key (user_id, food_id) references foods (user_id, id), foreign key (user_id, recipe_id) references recipes (user_id, id));
create index diary_by_date on diary_entries (user_id, local_date);
create table water_entries (like _row including defaults, primary key (user_id, id),
  local_date date not null, ml int not null check (ml between 1 and 10000), logged_at timestamptz not null);
create index water_by_date on water_entries (user_id, local_date);

-- Body -------------------------------------------------------------------------------------------
create table body_entries (like _row including defaults, primary key (user_id, id),
  kind text not null check (kind in ('weight','body_fat','waist','chest','arm','thigh','custom')), label text,
  value numeric(8,3) not null check (value > 0 and value < 1000), local_date date not null, measured_at timestamptz not null, note text,
  check (kind <> 'custom' or label is not null), check (kind <> 'body_fat' or value < 80));
create index body_by_kind on body_entries (user_id, kind, local_date);
create table progress_photos (like _row including defaults, primary key (user_id, id),
  local_date date not null, storage_path text not null, pose text, note text, uploaded_at timestamptz);
create table checkins (like _row including defaults, primary key (user_id, id),
  local_date date not null, sleep_quality int check (sleep_quality between 1 and 5), soreness int check (soreness between 1 and 5),
  fatigue int check (fatigue between 1 and 5), recovery int check (recovery between 1 and 5), notes text);

-- Coach ------------------------------------------------------------------------------------------
create table recommendations (like _row including defaults, primary key (user_id, id),
  exercise_id uuid not null, exercise_name text not null, based_on_workout_id uuid, engine_version int not null,
  action text not null check (action in ('increase','add_reps','maintain','reconsider')),
  confidence text not null check (confidence in ('high','moderate','low','insufficient')),
  load_convention text not null references load_conventions, current_weight_kg numeric(10,6), target_weight_kg numeric(10,6) check (target_weight_kg >= 0),
  target_reps int[] not null, target_sets int not null, previous_performance jsonb not null, explanation text not null, observations jsonb not null default '[]',
  status text not null default 'pending' check (status in ('pending','accepted','rejected')), decided_at timestamptz,
  outcome text check (outcome in ('met','partly_met','not_met','not_comparable')), outcome_performance jsonb, outcome_workout_id uuid, feedback text,
  foreign key (user_id, exercise_id) references exercises (user_id, id));
create table coach_messages (like _row including defaults, primary key (user_id, id),
  conversation_id uuid not null, role text not null check (role in ('user','assistant')), content text not null check (length(content) <= 20000),
  answered_by text check (answered_by in ('ai','calculations')), sent_at timestamptz not null);

drop table _row;

-- Synchronisation --------------------------------------------------------------------------------
create sequence rev_seq;
grant usage on sequence rev_seq to authenticated;

create table sync_ops (user_id uuid not null default auth.uid() references auth.users on delete cascade, op_id uuid not null, applied_at timestamptz not null default now(), primary key (user_id, op_id));
-- When two devices edit the same row, the newer edit wins and the other version is kept here.
create table sync_conflicts (id bigint generated always as identity primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  table_name text not null, row_id uuid not null, losing_row jsonb not null, created_at timestamptz not null default now());
create index on sync_conflicts (user_id);

-- Parents come before children.
create function sync_tables() returns text[] language sql immutable set search_path = '' as $$
  select array['profiles','preferences','nutrition_goals','goals','exercises','programs','workout_templates','template_exercises','workouts','workout_exercises','workout_sets',
    'foods','recipes','recipe_ingredients','diary_entries','water_entries','body_entries','progress_photos','checkins','recommendations','coach_messages'] $$;

create function stamp_row() returns trigger language plpgsql set search_path = 'public' as $$
begin
  -- One writer at a time per user, so revs become visible in order and a pull cannot skip one.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  if tg_op = 'UPDATE' then new.user_id := old.user_id; new.id := old.id; new.created_at := old.created_at; end if;
  new.updated_at := least(coalesce(new.updated_at, now()), now());
  new.rev := nextval('rev_seq');
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array sync_tables() loop
    execute format('alter table %I add foreign key (user_id) references auth.users (id) on delete cascade', t);
    execute format('create index on %I (user_id, rev)', t);
    execute format('create trigger stamp before insert or update on %I for each row execute function stamp_row()', t);
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_rows on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select, insert, update on %I to authenticated', t);
  end loop;
  foreach t in array array['sync_ops','sync_conflicts'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_rows on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select, insert on %I to authenticated', t);
  end loop;
  foreach t in array array['muscle_groups','equipment_categories','load_conventions','meal_categories','food_sources','exercise_library'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy readable on %I for select to authenticated using (true)', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to authenticated', t);
  end loop;
end $$;

create index workout_exercises_parent on workout_exercises (user_id, workout_id);
create index workout_exercises_exercise on workout_exercises (user_id, exercise_id);
create index workout_sets_parent on workout_sets (user_id, workout_exercise_id);
create index template_exercises_parent on template_exercises (user_id, template_id);
create index template_exercises_exercise on template_exercises (user_id, exercise_id);
create index workout_templates_program on workout_templates (user_id, program_id);
create index workouts_date on workouts (user_id, started_at desc);
create index workouts_template on workouts (user_id, template_id);
create index recipe_ingredients_parent on recipe_ingredients (user_id, recipe_id);
create index recommendations_exercise on recommendations (user_id, exercise_id, created_at desc);

-- ops: [{op_id, changes: [{table, row, base_rev}]}]. Each op is all-or-nothing; a failed op does not block the rest.
create function sync_push(ops jsonb) returns jsonb language plpgsql security invoker set search_path = 'public' as $$
declare
  uid uuid := auth.uid(); op jsonb; ch jsonb; results jsonb := '[]'; revs jsonb;
  t text; incoming jsonb; cur jsonb; merged jsonb; cols text; new_rev bigint; mine jsonb := '{}'; k text;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  for op in select * from jsonb_array_elements(ops) loop
    if exists (select 1 from sync_ops where user_id = uid and op_id = (op->>'op_id')::uuid) then
      results := results || jsonb_build_object('op_id', op->>'op_id', 'status', 'duplicate');
      continue;
    end if;
    begin
      revs := '[]';
      for ch in select * from jsonb_array_elements(op->'changes') loop
        t := ch->>'table';
        if t is null or not t = any (sync_tables()) then raise exception 'unknown table %', t; end if;
        incoming := (ch->'row') || jsonb_build_object('user_id', uid, 'updated_at', least(coalesce((ch->'row'->>'updated_at')::timestamptz, now()), now()));
        execute format('select to_jsonb(x) from %I x where user_id = $1 and id = $2', t) into cur using uid, (incoming->>'id')::uuid;
        k := t || (incoming->>'id');
        -- A row this same call already wrote is the client's own earlier edit, not a conflict.
        if cur is not null and (cur->>'rev')::bigint > greatest(coalesce((ch->>'base_rev')::bigint, 0), coalesce((mine->>k)::bigint, 0)) then
          execute format('select to_jsonb(jsonb_populate_record(null::%I, $1))', t) into merged using cur || incoming;
          if merged - '{rev,updated_at,created_at}'::text[] = cur - '{rev,updated_at,created_at}'::text[] then
            revs := revs || jsonb_build_object('table', t, 'id', cur->>'id', 'rev', (cur->>'rev')::bigint);
            continue;
          elsif (incoming->>'updated_at')::timestamptz < (cur->>'updated_at')::timestamptz then
            insert into sync_conflicts (user_id, table_name, row_id, losing_row) values (uid, t, (cur->>'id')::uuid, incoming);
            revs := revs || jsonb_build_object('table', t, 'id', cur->>'id', 'rev', (cur->>'rev')::bigint, 'row', cur - 'user_id');
            continue;
          end if;
          insert into sync_conflicts (user_id, table_name, row_id, losing_row) values (uid, t, (cur->>'id')::uuid, cur);
        end if;
        select string_agg(format('%I', a.attname), ',') into cols from pg_attribute a
          where a.attrelid = format('public.%I', t)::regclass and a.attnum > 0 and not a.attisdropped
            and (incoming ? a.attname) and a.attname <> 'rev' and (cur is null or a.attname <> 'created_at');
        if cur is null then
          execute format('insert into %1$I (%2$s) select %2$s from jsonb_populate_record(null::%1$I, $1) returning rev', t, cols) into new_rev using incoming;
        else
          execute format('update %1$I set (%2$s) = (select %2$s from jsonb_populate_record(null::%1$I, $1)) where user_id = $2 and id = $3 returning rev', t, cols)
            into new_rev using incoming, uid, (incoming->>'id')::uuid;
        end if;
        revs := revs || jsonb_build_object('table', t, 'id', incoming->>'id', 'rev', new_rev);
        mine := mine || jsonb_build_object(k, new_rev);
      end loop;
      insert into sync_ops (user_id, op_id) values (uid, (op->>'op_id')::uuid);
      results := results || jsonb_build_object('op_id', op->>'op_id', 'status', 'applied', 'revs', revs);
    exception when others then
      results := results || jsonb_build_object('op_id', op->>'op_id', 'status', 'rejected', 'error', sqlerrm);
    end;
  end loop;
  return results;
end $$;

create function sync_pull(since bigint, lim int default 500) returns jsonb language plpgsql stable security invoker set search_path = 'public' as $$
declare uid uuid := auth.uid(); q text; found jsonb;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  lim := least(greatest(lim, 1), 1000);
  select string_agg(format('(select %L::text t, to_jsonb(x) - ''user_id'' r, x.rev from %I x where user_id = $1 and rev > $2 order by rev limit $3)', t, t), ' union all ')
    into q from unnest(sync_tables()) t;
  execute format('select coalesce(jsonb_agg(jsonb_build_object(''table'', t, ''row'', r) order by rev), ''[]'') from (select * from (%s) a order by rev limit $3) b', q)
    into found using uid, since, lim;
  return jsonb_build_object('rows', found, 'cursor', coalesce((found->-1->'row'->>'rev')::bigint, since), 'more', jsonb_array_length(found) = lim);
end $$;

create function delete_account() returns void language sql security definer set search_path = '' as
$$ delete from auth.users where id = auth.uid() $$;

revoke execute on function sync_push(jsonb), sync_pull(bigint, int), delete_account() from public, anon;
grant execute on function sync_push(jsonb), sync_pull(bigint, int), delete_account() to authenticated;

-- Derived views: records are always computed from the sets, never stored ---------------------------
create view exercise_history with (security_invoker = true) as
  select w.user_id, e.exercise_id, e.exercise_name, e.muscle, w.id workout_id, w.name workout_name, w.local_date, w.started_at, e.id workout_exercise_id,
    e.position exercise_position, s.id set_id, s.position set_position, s.set_type, s.load_convention, s.weight_kg, s.reps, s.duration_seconds, s.rpe, s.rir, s.notes, s.completed_at
  from workouts w
  join workout_exercises e on e.user_id = w.user_id and e.workout_id = w.id and e.deleted_at is null
  join workout_sets s on s.user_id = e.user_id and s.workout_exercise_id = e.id and s.deleted_at is null
  where w.status = 'completed' and w.deleted_at is null and s.completed_at is not null;
create view personal_records with (security_invoker = true) as
  select user_id, exercise_id, load_convention, max(weight_kg) heaviest_kg,
    max(case when reps = 1 then weight_kg when reps between 2 and 12 then weight_kg * (1 + reps / 30.0) end) best_e1rm_kg
  from exercise_history
  where set_type <> 'warmup' and reps >= 1 and load_convention in ('barbell_total','dumbbell_per_hand','dumbbell_combined','machine_displayed')
  group by user_id, exercise_id, load_convention;
revoke all on exercise_history, personal_records from anon, authenticated;
grant select on exercise_history, personal_records to authenticated;

-- Private photo storage: each user can only reach their own folder ---------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('progress-photos', 'progress-photos', false, 10485760, array['image/jpeg','image/png','image/webp']);
create policy "own progress photos" on storage.objects for all to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
