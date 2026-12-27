-- ============================================================================
-- Consistency - Migration 003: Automatic Gym Check-ins (iPhone Location Shortcut)
-- Paste and run this script in: Supabase Dashboard -> SQL Editor
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Add a unique secret check-in token to each user profile
alter table public.profiles
  add column if not exists checkin_token text unique;

update public.profiles
set checkin_token = encode(gen_random_bytes(16), 'hex')
where checkin_token is null;

alter table public.profiles
  alter column checkin_token set default encode(gen_random_bytes(16), 'hex');

-- 2. GYM_CHECKINS table (exact entry timestamps)
create table if not exists public.gym_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  source text not null default 'shortcut' check (source in ('shortcut', 'manual')),
  created_at timestamptz not null default now()
);

create index if not exists idx_gym_checkins_user_time
  on public.gym_checkins (user_id, checked_in_at desc);

alter table public.gym_checkins enable row level security;

-- Owner can view and delete their own check-ins (e.g. if accidentally walked past gym)
drop policy if exists "gym_checkins_select_own" on public.gym_checkins;
create policy "gym_checkins_select_own" on public.gym_checkins
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "gym_checkins_delete_own" on public.gym_checkins;
create policy "gym_checkins_delete_own" on public.gym_checkins
  for delete to authenticated using (auth.uid() = user_id);

-- Linked partner can view check-ins (read-only)
drop policy if exists "gym_checkins_select_partner" on public.gym_checkins;
create policy "gym_checkins_select_partner" on public.gym_checkins
  for select to authenticated using (public.are_partners(auth.uid(), user_id));

-- 3. RPC called by Vercel /api/checkin webhook using the user's secret checkin_token
-- Guards against duplicate check-ins within 3 hours.
create or replace function public.log_gym_checkin(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_recent timestamptz;
  v_now timestamptz := now();
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return jsonb_build_object('ok', false, 'error', 'Invalid token');
  end if;

  select id into v_user_id
  from public.profiles
  where checkin_token = trim(p_token)
  limit 1;

  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'Token not found');
  end if;

  -- Prevent duplicate check-ins within a 3-hour window
  select checked_in_at into v_recent
  from public.gym_checkins
  where user_id = v_user_id
    and checked_in_at > (v_now - interval '3 hours')
  order by checked_in_at desc
  limit 1;

  if v_recent is not null then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'checked_in_at', v_recent
    );
  end if;

  insert into public.gym_checkins (user_id, checked_in_at, source)
  values (v_user_id, v_now, 'shortcut');

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'checked_in_at', v_now
  );
end;
$$;

grant execute on function public.log_gym_checkin(text) to anon, authenticated;

-- 4. RPC for user to rotate/regenerate their secret check-in link anytime
create or replace function public.regenerate_checkin_token()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_new text := encode(gen_random_bytes(16), 'hex');
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  update public.profiles
  set checkin_token = v_new, updated_at = now()
  where id = v_uid;

  return v_new;
end;
$$;

grant execute on function public.regenerate_checkin_token() to authenticated;
