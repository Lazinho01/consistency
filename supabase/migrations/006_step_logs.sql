-- ============================================================================
-- Consistency - Migration 006: Automatic Daily Step Count (Apple Health Sync)
-- Paste and run this script in: Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Daily step goal on profiles
alter table public.profiles
  add column if not exists daily_step_goal integer not null default 10000
  check (daily_step_goal > 0);

-- 2. STEP_LOGS table (one row per user per day, upserted on each sync)
create table if not exists public.step_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  logged_date date not null default current_date,
  steps integer not null default 0 check (steps >= 0 and steps <= 250000),
  updated_at timestamptz not null default now(),
  constraint step_logs_user_date_unique unique (user_id, logged_date)
);

create index if not exists idx_step_logs_user_date
  on public.step_logs (user_id, logged_date desc);

alter table public.step_logs enable row level security;

-- Owner can view their own step logs
drop policy if exists "step_logs_select_own" on public.step_logs;
create policy "step_logs_select_own" on public.step_logs
  for select to authenticated using (auth.uid() = user_id);

-- Linked partner can view step logs (read-only)
drop policy if exists "step_logs_select_partner" on public.step_logs;
create policy "step_logs_select_partner" on public.step_logs
  for select to authenticated using (public.are_partners(auth.uid(), user_id));

-- 3. RPC called by Vercel /api/steps using the user's existing checkin_token
create or replace function public.sync_daily_steps(
  p_token text,
  p_steps integer,
  p_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_tz text;
  v_date date;
  v_now timestamptz := now();
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return jsonb_build_object('ok', false, 'error', 'Invalid token');
  end if;

  if p_steps is null or p_steps < 0 or p_steps > 250000 then
    return jsonb_build_object('ok', false, 'error', 'Invalid steps value');
  end if;

  select id, coalesce(timezone, 'Europe/Belgrade')
  into v_user_id, v_tz
  from public.profiles
  where checkin_token = trim(p_token)
  limit 1;

  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'Token not found');
  end if;

  v_date := coalesce(p_date, (v_now at time zone v_tz)::date);

  insert into public.step_logs (user_id, logged_date, steps, updated_at)
  values (v_user_id, v_date, p_steps, v_now)
  on conflict (user_id, logged_date)
  do update set
    steps = excluded.steps,
    updated_at = excluded.updated_at;

  return jsonb_build_object(
    'ok', true,
    'logged_date', v_date,
    'steps', p_steps,
    'updated_at', v_now
  );
end;
$$;

grant execute on function public.sync_daily_steps(text, integer, date) to anon, authenticated;
