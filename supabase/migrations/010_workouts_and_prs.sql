-- ============================================================================
-- Consistency - Migration 010: Workouts, Exercises & Personal Bests (Private)
-- Paste and run this script in: Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. WORKOUT_SPLITS (e.g. Push, Pull, Legs, Upper, Cardio)
create table if not exists public.workout_splits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text not null default 'emerald' check (color in ('emerald', 'cyan', 'violet', 'amber', 'rose')),
  notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_workout_splits_user
  on public.workout_splits (user_id, sort_order, created_at);

-- 2. WORKOUT_EXERCISES (exercises inside a split + Personal Best fields)
create table if not exists public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  split_id uuid not null references public.workout_splits(id) on delete cascade,
  name text not null,
  target_sets integer not null default 3 check (target_sets > 0 and target_sets <= 30),
  target_reps text not null default '8-12',
  best_weight_kg numeric(6, 2) check (best_weight_kg is null or best_weight_kg >= 0),
  best_reps integer check (best_reps is null or best_reps > 0),
  best_achieved_at date,
  notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_workout_exercises_split
  on public.workout_exercises (split_id, sort_order, created_at);

-- 3. WORKOUT_SET_LOGS (per-set history for progression charts & automatic PRs)
create table if not exists public.workout_set_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id uuid not null references public.workout_exercises(id) on delete cascade,
  logged_date date not null default current_date,
  set_number integer not null default 1 check (set_number > 0),
  weight_kg numeric(6, 2) not null check (weight_kg >= 0),
  reps integer not null check (reps > 0),
  is_pr boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_workout_set_logs_exercise_date
  on public.workout_set_logs (exercise_id, logged_date desc, created_at desc);

create index if not exists idx_workout_set_logs_user
  on public.workout_set_logs (user_id, logged_date desc);

-- 4. Optional tag linking a gym_checkin to the split performed that day
alter table public.gym_checkins
  add column if not exists split_id uuid references public.workout_splits(id) on delete set null;

-- ============================================================================
-- ROW LEVEL SECURITY (Strictly private to owner for now)
-- ============================================================================

alter table public.workout_splits enable row level security;
alter table public.workout_exercises enable row level security;
alter table public.workout_set_logs enable row level security;

drop policy if exists "workout_splits_all_own" on public.workout_splits;
create policy "workout_splits_all_own" on public.workout_splits
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "workout_exercises_all_own" on public.workout_exercises;
create policy "workout_exercises_all_own" on public.workout_exercises
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "workout_set_logs_all_own" on public.workout_set_logs;
create policy "workout_set_logs_all_own" on public.workout_set_logs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Allow owner to tag their own gym_checkins with a split_id
drop policy if exists "gym_checkins_update_own" on public.gym_checkins;
create policy "gym_checkins_update_own" on public.gym_checkins
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
