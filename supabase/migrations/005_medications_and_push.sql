-- ============================================================================
-- Consistency - Migration 005: Medications, Supplements & iPhone Web Push
-- Paste and run this script in: Supabase Dashboard -> SQL Editor
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Profile columns for medication sharing & timezone
alter table public.profiles
  add column if not exists share_medications boolean not null default true,
  add column if not exists timezone text not null default 'Europe/Belgrade';

-- 2. MEDICATIONS & SUPPLEMENTS
create table if not exists public.medications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  dosage text,
  intake_timing text not null default 'anytime' check (
    intake_timing in ('before_meal', 'with_meal', 'after_meal', 'anytime')
  ),
  times text[] not null default array['08:00']::text[],
  days_of_week int[] not null default array[1,2,3,4,5,6,7]::int[],
  start_date date not null default current_date,
  end_date date,
  stock_count integer check (stock_count is null or stock_count >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_medications_user on public.medications (user_id, active);

-- 3. MEDICATION_LOGS (daily check-offs per scheduled time)
create table if not exists public.medication_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  medication_id uuid not null references public.medications(id) on delete cascade,
  logged_date date not null default current_date,
  scheduled_time text not null,
  taken_at timestamptz not null default now(),
  constraint medication_logs_unique_dose unique (medication_id, logged_date, scheduled_time)
);

create index if not exists idx_medication_logs_user_date
  on public.medication_logs (user_id, logged_date);

-- 4. PUSH_SUBSCRIPTIONS (iPhone / browser Web Push endpoints)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user on public.push_subscriptions (user_id);

-- 5. MEDICATION_NOTIFICATIONS_SENT (deduplication log for push reminders)
create table if not exists public.medication_notifications_sent (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  medication_id uuid not null references public.medications(id) on delete cascade,
  logged_date date not null,
  scheduled_time text not null,
  sent_at timestamptz not null default now(),
  constraint med_notif_sent_unique unique (medication_id, logged_date, scheduled_time)
);

-- 6. INTERNAL_SECRETS (RLS enabled with ZERO direct client access; RPC-only)
create table if not exists public.internal_secrets (
  key text primary key,
  value text not null,
  created_at timestamptz not null default now()
);

insert into public.internal_secrets (key, value)
values ('cron_secret', encode(gen_random_bytes(24), 'hex'))
on conflict (key) do nothing;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table public.medications enable row level security;
alter table public.medication_logs enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.medication_notifications_sent enable row level security;
alter table public.internal_secrets enable row level security;

-- MEDICATIONS: owner full CRUD + partner read-only if share_medications = true
drop policy if exists "medications_all_own" on public.medications;
create policy "medications_all_own" on public.medications
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "medications_select_partner" on public.medications;
create policy "medications_select_partner" on public.medications
  for select to authenticated
  using (
    public.are_partners(auth.uid(), user_id)
    and exists (
      select 1 from public.profiles p
      where p.id = medications.user_id and p.share_medications = true
    )
  );

-- MEDICATION_LOGS: owner full CRUD + partner read-only if share_medications = true
drop policy if exists "medication_logs_all_own" on public.medication_logs;
create policy "medication_logs_all_own" on public.medication_logs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "medication_logs_select_partner" on public.medication_logs;
create policy "medication_logs_select_partner" on public.medication_logs
  for select to authenticated
  using (
    public.are_partners(auth.uid(), user_id)
    and exists (
      select 1 from public.profiles p
      where p.id = medication_logs.user_id and p.share_medications = true
    )
  );

-- PUSH_SUBSCRIPTIONS: strictly private to owner
drop policy if exists "push_subscriptions_all_own" on public.push_subscriptions;
create policy "push_subscriptions_all_own" on public.push_subscriptions
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- CRON RPC FUNCTIONS (SECURITY DEFINER, PROTECTED BY cron_secret)
-- ============================================================================

create or replace function public.get_due_medication_reminders(p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_valid boolean;
  v_result jsonb := '[]'::jsonb;
  v_rec record;
begin
  select exists (
    select 1 from public.internal_secrets
    where key = 'cron_secret' and value = coalesce(p_secret, '')
  ) into v_valid;

  if not v_valid then
    raise exception 'Unauthorized';
  end if;

  for v_rec in
    with active_doses as (
      select
        m.id as medication_id,
        m.user_id,
        m.name,
        m.dosage,
        m.intake_timing,
        m.stock_count,
        m.low_stock_threshold,
        sched.t as scheduled_time,
        (now() at time zone coalesce(p.timezone, 'Europe/Belgrade')) as local_now,
        (now() at time zone coalesce(p.timezone, 'Europe/Belgrade'))::date as local_date
      from public.medications m
      join public.profiles p on p.id = m.user_id
      cross join lateral unnest(m.times) as sched(t)
      where m.active = true
        and m.start_date <= (now() at time zone coalesce(p.timezone, 'Europe/Belgrade'))::date
        and (m.end_date is null or m.end_date >= (now() at time zone coalesce(p.timezone, 'Europe/Belgrade'))::date)
        and extract(isodow from (now() at time zone coalesce(p.timezone, 'Europe/Belgrade')))::int = any(m.days_of_week)
        and sched.t ~ '^\d{2}:\d{2}$'
    ),
    due_doses as (
      select
        ad.*,
        (ad.local_date + ad.scheduled_time::time) as scheduled_ts
      from active_doses ad
      where (ad.local_date + ad.scheduled_time::time) <= ad.local_now
        and (ad.local_date + ad.scheduled_time::time) >= (ad.local_now - interval '25 minutes')
        and not exists (
          select 1 from public.medication_logs ml
          where ml.medication_id = ad.medication_id
            and ml.logged_date = ad.local_date
            and ml.scheduled_time = ad.scheduled_time
        )
        and not exists (
          select 1 from public.medication_notifications_sent ns
          where ns.medication_id = ad.medication_id
            and ns.logged_date = ad.local_date
            and ns.scheduled_time = ad.scheduled_time
        )
    )
    select
      dd.medication_id,
      dd.user_id,
      dd.name,
      dd.dosage,
      dd.intake_timing,
      dd.stock_count,
      dd.low_stock_threshold,
      dd.scheduled_time,
      dd.local_date,
      ps.endpoint,
      ps.p256dh,
      ps.auth
    from due_doses dd
    join public.push_subscriptions ps on ps.user_id = dd.user_id
  loop
    insert into public.medication_notifications_sent (
      user_id, medication_id, logged_date, scheduled_time
    )
    values (
      v_rec.user_id, v_rec.medication_id, v_rec.local_date, v_rec.scheduled_time
    )
    on conflict (medication_id, logged_date, scheduled_time) do nothing;

    v_result := v_result || jsonb_build_object(
      'endpoint', v_rec.endpoint,
      'p256dh', v_rec.p256dh,
      'auth', v_rec.auth,
      'medication_id', v_rec.medication_id,
      'name', v_rec.name,
      'dosage', v_rec.dosage,
      'intake_timing', v_rec.intake_timing,
      'scheduled_time', v_rec.scheduled_time,
      'stock_count', v_rec.stock_count,
      'low_stock_threshold', v_rec.low_stock_threshold
    );
  end loop;

  return v_result;
end;
$$;

grant execute on function public.get_due_medication_reminders(text) to anon, authenticated;

create or replace function public.delete_expired_push_subscription(p_secret text, p_endpoint text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_valid boolean;
begin
  select exists (
    select 1 from public.internal_secrets
    where key = 'cron_secret' and value = coalesce(p_secret, '')
  ) into v_valid;

  if not v_valid then
    raise exception 'Unauthorized';
  end if;

  delete from public.push_subscriptions where endpoint = p_endpoint;
end;
$$;

grant execute on function public.delete_expired_push_subscription(text, text) to anon, authenticated;

-- Print your generated cron_secret so you can paste it into Vercel & cron-job.org
select value as cron_secret from public.internal_secrets where key = 'cron_secret';
