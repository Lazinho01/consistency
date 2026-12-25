-- ============================================================================
-- Consistency - Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Paste and run this entire script in: Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. PROFILES (1:1 with auth.users, strictly private per user)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  daily_calorie_goal integer not null default 2200 check (daily_calorie_goal > 0),
  protein_goal integer not null default 150 check (protein_goal >= 0),
  carbs_goal integer not null default 220 check (carbs_goal >= 0),
  fat_goal integer not null default 70 check (fat_goal >= 0),
  water_goal_ml integer not null default 2500 check (water_goal_ml > 0),
  target_weight_kg numeric(5, 2),
  height_cm integer,
  birth_year integer,
  gender text check (gender in ('male', 'female')),
  activity_level text default 'moderate' check (
    activity_level in ('sedentary', 'light', 'moderate', 'active', 'very_active')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Automatically create a profile row whenever a new user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. INGREDIENTS (Shared catalog across all authenticated users)
create table if not exists public.ingredients (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users(id) on delete set null,
  name text not null,
  brand text,
  barcode text unique,
  kcal_per_100g numeric(7, 2) not null check (kcal_per_100g >= 0),
  protein_per_100g numeric(6, 2) not null default 0 check (protein_per_100g >= 0),
  carbs_per_100g numeric(6, 2) not null default 0 check (carbs_per_100g >= 0),
  fat_per_100g numeric(6, 2) not null default 0 check (fat_per_100g >= 0),
  unit text not null default 'g' check (unit in ('g', 'ml')),
  source text not null default 'manual' check (source in ('manual', 'openfoodfacts', 'seed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_ingredients_name on public.ingredients using btree (lower(name));
create index if not exists idx_ingredients_barcode on public.ingredients (barcode) where barcode is not null;

-- 3. RECIPES (Private custom meals per user)
create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  servings numeric(5, 2) not null default 1 check (servings > 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_recipes_user on public.recipes (user_id);

-- 4. RECIPE_INGREDIENTS (Ingredients + amounts inside a recipe)
create table if not exists public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  grams numeric(7, 2) not null check (grams > 0)
);

create index if not exists idx_recipe_ingredients_recipe on public.recipe_ingredients (recipe_id);

-- 5. FOOD_LOGS (Private daily nutrition diary with macro snapshot)
create table if not exists public.food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  logged_date date not null default current_date,
  meal_type text not null default 'lunch' check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  ingredient_id uuid references public.ingredients(id) on delete set null,
  recipe_id uuid references public.recipes(id) on delete set null,
  item_name text not null,
  amount numeric(7, 2) not null check (amount > 0),
  unit text not null default 'g',
  kcal numeric(7, 2) not null default 0,
  protein numeric(6, 2) not null default 0,
  carbs numeric(6, 2) not null default 0,
  fat numeric(6, 2) not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_food_logs_user_date on public.food_logs (user_id, logged_date);

-- 6. WATER_LOGS (Private daily water intake)
create table if not exists public.water_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  logged_date date not null default current_date,
  amount_ml integer not null check (amount_ml > 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_water_logs_user_date on public.water_logs (user_id, logged_date);

-- 7. WEIGHT_LOGS (Private body weight history)
create table if not exists public.weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  logged_date date not null default current_date,
  weight_kg numeric(5, 2) not null check (weight_kg > 20 and weight_kg < 400),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_weight_logs_user_date on public.weight_logs (user_id, logged_date desc);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.ingredients enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.food_logs enable row level security;
alter table public.water_logs enable row level security;
alter table public.weight_logs enable row level security;

-- PROFILES: users can read/insert/update only their own profile
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- INGREDIENTS: shared catalog (everyone authenticated can read & add; author can edit/delete)
drop policy if exists "ingredients_select_all" on public.ingredients;
create policy "ingredients_select_all" on public.ingredients
  for select to authenticated using (true);

drop policy if exists "ingredients_insert_auth" on public.ingredients;
create policy "ingredients_insert_auth" on public.ingredients
  for insert to authenticated with check (auth.uid() = created_by);

drop policy if exists "ingredients_update_own" on public.ingredients;
create policy "ingredients_update_own" on public.ingredients
  for update to authenticated using (auth.uid() = created_by) with check (auth.uid() = created_by);

drop policy if exists "ingredients_delete_own" on public.ingredients;
create policy "ingredients_delete_own" on public.ingredients
  for delete to authenticated using (auth.uid() = created_by);

-- RECIPES: strictly private to owner
drop policy if exists "recipes_all_own" on public.recipes;
create policy "recipes_all_own" on public.recipes
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- RECIPE_INGREDIENTS: strictly private via parent recipe ownership
drop policy if exists "recipe_ingredients_all_own" on public.recipe_ingredients;
create policy "recipe_ingredients_all_own" on public.recipe_ingredients
  for all to authenticated
  using (
    exists (
      select 1 from public.recipes r
      where r.id = recipe_ingredients.recipe_id and r.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.recipes r
      where r.id = recipe_ingredients.recipe_id and r.user_id = auth.uid()
    )
  );

-- FOOD_LOGS: strictly private to owner
drop policy if exists "food_logs_all_own" on public.food_logs;
create policy "food_logs_all_own" on public.food_logs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- WATER_LOGS: strictly private to owner
drop policy if exists "water_logs_all_own" on public.water_logs;
create policy "water_logs_all_own" on public.water_logs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- WEIGHT_LOGS: strictly private to owner
drop policy if exists "weight_logs_all_own" on public.weight_logs;
create policy "weight_logs_all_own" on public.weight_logs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- STARTER SHARED INGREDIENTS (Basic everyday staples)
-- ============================================================================
insert into public.ingredients (name, brand, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, unit, source)
select * from (
  values
    ('Pileća prsa (sveža)', 'Osnovno', 110::numeric, 23.1::numeric, 0::numeric, 1.2::numeric, 'g', 'seed'),
    ('Jaja (cela)', 'Osnovno', 143::numeric, 12.6::numeric, 0.7::numeric, 9.5::numeric, 'g', 'seed'),
    ('Ovsene pahuljice', 'Osnovno', 379::numeric, 13.2::numeric, 67.7::numeric, 6.5::numeric, 'g', 'seed'),
    ('Pirinač beli (suvi)', 'Osnovno', 360::numeric, 6.6::numeric, 79.3::numeric, 0.6::numeric, 'g', 'seed'),
    ('Grčki jogurt 2%', 'Osnovno', 73::numeric, 9.9::numeric, 3.9::numeric, 1.9::numeric, 'g', 'seed'),
    ('Mleko 2.8% mm', 'Osnovno', 57::numeric, 3.2::numeric, 4.7::numeric, 2.8::numeric, 'ml', 'seed'),
    ('Banana', 'Osnovno', 89::numeric, 1.1::numeric, 22.8::numeric, 0.3::numeric, 'g', 'seed'),
    ('Maslinovo ulje', 'Osnovno', 884::numeric, 0::numeric, 0::numeric, 100::numeric, 'ml', 'seed'),
    ('Whey protein (prosečan)', 'Osnovno', 395::numeric, 78::numeric, 7::numeric, 6::numeric, 'g', 'seed'),
    ('Krompir (sirovi)', 'Osnovno', 77::numeric, 2.0::numeric, 17.5::numeric, 0.1::numeric, 'g', 'seed')
) as seed_data(name, brand, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, unit, source)
where not exists (
  select 1 from public.ingredients i where i.source = 'seed' and i.name = seed_data.name
);
