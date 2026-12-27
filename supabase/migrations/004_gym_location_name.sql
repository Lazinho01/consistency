-- ============================================================================
-- Consistency - Migration 004: Add gym_name to gym_checkins
-- Paste and run this script in: Supabase Dashboard -> SQL Editor
-- ============================================================================

alter table public.gym_checkins
  add column if not exists gym_name text;

-- Replace 1-arg RPC with optional p_gym_name parameter (backward compatible)
drop function if exists public.log_gym_checkin(text);

create or replace function public.log_gym_checkin(
  p_token text,
  p_gym_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_recent timestamptz;
  v_recent_gym text;
  v_now timestamptz := now();
  v_clean_gym text := nullif(left(trim(coalesce(p_gym_name, '')), 100), '');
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
  select checked_in_at, gym_name into v_recent, v_recent_gym
  from public.gym_checkins
  where user_id = v_user_id
    and checked_in_at > (v_now - interval '3 hours')
  order by checked_in_at desc
  limit 1;

  if v_recent is not null then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'checked_in_at', v_recent,
      'gym_name', v_recent_gym
    );
  end if;

  insert into public.gym_checkins (user_id, checked_in_at, source, gym_name)
  values (v_user_id, v_now, 'shortcut', v_clean_gym);

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'checked_in_at', v_now,
    'gym_name', v_clean_gym
  );
end;
$$;

grant execute on function public.log_gym_checkin(text, text) to anon, authenticated;
