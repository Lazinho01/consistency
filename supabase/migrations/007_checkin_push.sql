-- ============================================================================
-- Consistency - Migration 007: Push Notifications on Gym Check-in
-- Paste and run this script in: Supabase Dashboard -> SQL Editor
-- ============================================================================

create or replace function public.get_push_subscriptions_for_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_subs jsonb;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return '[]'::jsonb;
  end if;

  select id into v_user_id
  from public.profiles
  where checkin_token = trim(p_token)
  limit 1;

  if v_user_id is null then
    return '[]'::jsonb;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'endpoint', ps.endpoint,
        'p256dh', ps.p256dh,
        'auth', ps.auth
      )
    ),
    '[]'::jsonb
  )
  into v_subs
  from public.push_subscriptions ps
  where ps.user_id = v_user_id;

  return v_subs;
end;
$$;

grant execute on function public.get_push_subscriptions_for_token(text) to anon, authenticated;
