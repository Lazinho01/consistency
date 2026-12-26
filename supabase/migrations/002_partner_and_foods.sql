-- ============================================================================
-- Consistency - Migration 002: Partner Sharing + 140+ Whole Foods Catalog
-- Paste and run this script in: Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Add category column to ingredients & share_weight toggle to profiles
alter table public.ingredients
  add column if not exists category text not null default 'Ostalo';

create index if not exists idx_ingredients_category on public.ingredients (category);

alter table public.profiles
  add column if not exists share_weight boolean not null default true;

-- 2. PARTNER INVITES (6-char code valid for 24h)
create table if not exists public.partner_invites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

create index if not exists idx_partner_invites_code on public.partner_invites (code);

-- 3. PARTNER LINKS (Mutual read-only visibility between two connected users)
create table if not exists public.partner_links (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references auth.users(id) on delete cascade,
  user_b uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint partner_links_distinct_users check (user_a <> user_b),
  constraint partner_links_unique_a unique (user_a),
  constraint partner_links_unique_b unique (user_b)
);

create index if not exists idx_partner_links_a on public.partner_links (user_a);
create index if not exists idx_partner_links_b on public.partner_links (user_b);

alter table public.partner_invites enable row level security;
alter table public.partner_links enable row level security;

-- Helper function: checks if two users are linked partners
create or replace function public.are_partners(uid1 uuid, uid2 uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.partner_links
    where (user_a = uid1 and user_b = uid2)
       or (user_a = uid2 and user_b = uid1)
  );
$$;

-- Helper RPC: generate (or replace) a fresh 6-char invite code for the caller
create or replace function public.create_partner_invite()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text := '';
  v_i int;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if exists (select 1 from public.partner_links where user_a = v_uid or user_b = v_uid) then
    raise exception 'Već si povezan sa partnerom. Prvo prekini postojeću vezu.';
  end if;

  delete from public.partner_invites where created_by = v_uid;

  loop
    v_code := '';
    for v_i in 1..6 loop
      v_code := v_code || substr(v_chars, floor(random() * length(v_chars) + 1)::int, 1);
    end loop;
    exit when not exists (select 1 from public.partner_invites where code = v_code);
  end loop;

  insert into public.partner_invites (code, created_by, expires_at)
  values (v_code, v_uid, now() + interval '24 hours');

  return v_code;
end;
$$;

-- Helper RPC: accept a partner's 6-char invite code and create mutual link
create or replace function public.accept_partner_invite(invite_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := upper(trim(invite_code));
  v_inviter uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select created_by into v_inviter
  from public.partner_invites
  where code = v_clean and expires_at > now()
  limit 1;

  if v_inviter is null then
    raise exception 'Kod je neispravan ili je istekao.';
  end if;

  if v_inviter = v_uid then
    raise exception 'Ne možeš iskoristiti sopstveni kod.';
  end if;

  if exists (select 1 from public.partner_links where user_a = v_uid or user_b = v_uid) then
    raise exception 'Već si povezan sa partnerom.';
  end if;

  if exists (select 1 from public.partner_links where user_a = v_inviter or user_b = v_inviter) then
    raise exception 'Taj korisnik je već povezan sa drugim partnerom.';
  end if;

  insert into public.partner_links (user_a, user_b)
  values (least(v_uid, v_inviter), greatest(v_uid, v_inviter));

  delete from public.partner_invites where created_by in (v_uid, v_inviter);

  return v_inviter;
end;
$$;

-- Helper RPC: unlink partner for caller
create or replace function public.unlink_partner()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  delete from public.partner_links where user_a = v_uid or user_b = v_uid;
end;
$$;

-- RLS policies for partner_invites & partner_links
drop policy if exists "partner_invites_own" on public.partner_invites;
create policy "partner_invites_own" on public.partner_invites
  for all to authenticated
  using (auth.uid() = created_by)
  with check (auth.uid() = created_by);

drop policy if exists "partner_links_select_own" on public.partner_links;
create policy "partner_links_select_own" on public.partner_links
  for select to authenticated
  using (auth.uid() = user_a or auth.uid() = user_b);

drop policy if exists "partner_links_delete_own" on public.partner_links;
create policy "partner_links_delete_own" on public.partner_links
  for delete to authenticated
  using (auth.uid() = user_a or auth.uid() = user_b);

-- Allow linked partners READ-ONLY access to profiles, food_logs, water_logs, and weight_logs (if share_weight = true)
drop policy if exists "profiles_select_partner" on public.profiles;
create policy "profiles_select_partner" on public.profiles
  for select to authenticated
  using (public.are_partners(auth.uid(), id));

drop policy if exists "food_logs_select_partner" on public.food_logs;
create policy "food_logs_select_partner" on public.food_logs
  for select to authenticated
  using (public.are_partners(auth.uid(), user_id));

drop policy if exists "water_logs_select_partner" on public.water_logs;
create policy "water_logs_select_partner" on public.water_logs
  for select to authenticated
  using (public.are_partners(auth.uid(), user_id));

drop policy if exists "weight_logs_select_partner" on public.weight_logs;
create policy "weight_logs_select_partner" on public.weight_logs
  for select to authenticated
  using (
    public.are_partners(auth.uid(), user_id)
    and exists (
      select 1 from public.profiles p
      where p.id = weight_logs.user_id and p.share_weight = true
    )
  );

-- ============================================================================
-- UPDATE CATEGORIES ON EXISTING 10 SEED INGREDIENTS
-- ============================================================================
update public.ingredients set category = 'Meso i riba' where source = 'seed' and name = 'Pileća prsa (sveža)';
update public.ingredients set category = 'Mlečno i jaja' where source = 'seed' and name in ('Jaja (cela)', 'Grčki jogurt 2%', 'Mleko 2.8% mm');
update public.ingredients set category = 'Žitarice i pekara' where source = 'seed' and name in ('Ovsene pahuljice', 'Pirinač beli (suvi)');
update public.ingredients set category = 'Voće' where source = 'seed' and name = 'Banana';
update public.ingredients set category = 'Orašasti i masti' where source = 'seed' and name = 'Maslinovo ulje';
update public.ingredients set category = 'Povrće' where source = 'seed' and name = 'Krompir (sirovi)';
update public.ingredients set category = 'Ostalo' where source = 'seed' and name = 'Whey protein (prosečan)';

-- ============================================================================
-- SEED 135+ NON-BARCODED WHOLE FOODS (Voće, Povrće, Meso, Delikates, Mlečno...)
-- ============================================================================
insert into public.ingredients (name, brand, category, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, unit, source)
select * from (
  values
    -- VOĆE
    ('Jabuka', 'Sveže', 'Voće', 52::numeric, 0.3::numeric, 13.8::numeric, 0.2::numeric, 'g', 'seed'),
    ('Kruška', 'Sveže', 'Voće', 57::numeric, 0.4::numeric, 15.2::numeric, 0.1::numeric, 'g', 'seed'),
    ('Pomorandža', 'Sveže', 'Voće', 47::numeric, 0.9::numeric, 11.8::numeric, 0.1::numeric, 'g', 'seed'),
    ('Mandarina', 'Sveže', 'Voće', 53::numeric, 0.8::numeric, 13.3::numeric, 0.3::numeric, 'g', 'seed'),
    ('Limun', 'Sveže', 'Voće', 29::numeric, 1.1::numeric, 9.3::numeric, 0.3::numeric, 'g', 'seed'),
    ('Grejpfrut', 'Sveže', 'Voće', 42::numeric, 0.8::numeric, 10.7::numeric, 0.1::numeric, 'g', 'seed'),
    ('Jagode', 'Sveže', 'Voće', 32::numeric, 0.7::numeric, 7.7::numeric, 0.3::numeric, 'g', 'seed'),
    ('Maline', 'Sveže', 'Voće', 52::numeric, 1.2::numeric, 11.9::numeric, 0.7::numeric, 'g', 'seed'),
    ('Borovnice', 'Sveže', 'Voće', 57::numeric, 0.7::numeric, 14.5::numeric, 0.3::numeric, 'g', 'seed'),
    ('Kupine', 'Sveže', 'Voće', 43::numeric, 1.4::numeric, 9.6::numeric, 0.5::numeric, 'g', 'seed'),
    ('Trešnje', 'Sveže', 'Voće', 63::numeric, 1.1::numeric, 16.0::numeric, 0.2::numeric, 'g', 'seed'),
    ('Višnje', 'Sveže', 'Voće', 50::numeric, 1.0::numeric, 12.2::numeric, 0.3::numeric, 'g', 'seed'),
    ('Breskva', 'Sveže', 'Voće', 39::numeric, 0.9::numeric, 9.5::numeric, 0.3::numeric, 'g', 'seed'),
    ('Nektarina', 'Sveže', 'Voće', 44::numeric, 1.1::numeric, 10.6::numeric, 0.3::numeric, 'g', 'seed'),
    ('Kajsija', 'Sveže', 'Voće', 48::numeric, 1.4::numeric, 11.1::numeric, 0.4::numeric, 'g', 'seed'),
    ('Šljiva', 'Sveže', 'Voće', 46::numeric, 0.7::numeric, 11.4::numeric, 0.3::numeric, 'g', 'seed'),
    ('Grožđe (belo/crno)', 'Sveže', 'Voće', 69::numeric, 0.7::numeric, 18.1::numeric, 0.2::numeric, 'g', 'seed'),
    ('Lubenica', 'Sveže', 'Voće', 30::numeric, 0.6::numeric, 7.6::numeric, 0.2::numeric, 'g', 'seed'),
    ('Dinja', 'Sveže', 'Voće', 34::numeric, 0.8::numeric, 8.2::numeric, 0.2::numeric, 'g', 'seed'),
    ('Kivi', 'Sveže', 'Voće', 61::numeric, 1.1::numeric, 14.7::numeric, 0.5::numeric, 'g', 'seed'),
    ('Ananas', 'Sveže', 'Voće', 50::numeric, 0.5::numeric, 13.1::numeric, 0.1::numeric, 'g', 'seed'),
    ('Mango', 'Sveže', 'Voće', 60::numeric, 0.8::numeric, 15.0::numeric, 0.4::numeric, 'g', 'seed'),
    ('Nar', 'Sveže', 'Voće', 83::numeric, 1.7::numeric, 18.7::numeric, 1.2::numeric, 'g', 'seed'),
    ('Smokva sveža', 'Sveže', 'Voće', 74::numeric, 0.8::numeric, 19.2::numeric, 0.3::numeric, 'g', 'seed'),
    ('Avokado', 'Sveže', 'Voće', 160::numeric, 2.0::numeric, 8.5::numeric, 14.7::numeric, 'g', 'seed'),
    ('Urme (suve)', 'Suvo voće', 'Voće', 277::numeric, 1.8::numeric, 75.0::numeric, 0.2::numeric, 'g', 'seed'),
    ('Suve šljive', 'Suvo voće', 'Voće', 240::numeric, 2.2::numeric, 63.9::numeric, 0.4::numeric, 'g', 'seed'),
    ('Suvo grožđe', 'Suvo voće', 'Voće', 299::numeric, 3.1::numeric, 79.2::numeric, 0.5::numeric, 'g', 'seed'),

    -- POVRĆE
    ('Paradajz', 'Sveže', 'Povrće', 18::numeric, 0.9::numeric, 3.9::numeric, 0.2::numeric, 'g', 'seed'),
    ('Čeri paradajz', 'Sveže', 'Povrće', 18::numeric, 0.9::numeric, 3.9::numeric, 0.2::numeric, 'g', 'seed'),
    ('Krastavac', 'Sveže', 'Povrće', 15::numeric, 0.7::numeric, 3.6::numeric, 0.1::numeric, 'g', 'seed'),
    ('Paprika (crvena/žuta)', 'Sveže', 'Povrće', 31::numeric, 1.0::numeric, 6.0::numeric, 0.3::numeric, 'g', 'seed'),
    ('Paprika zelena (babura)', 'Sveže', 'Povrće', 20::numeric, 0.9::numeric, 4.6::numeric, 0.2::numeric, 'g', 'seed'),
    ('Zelena salata', 'Sveže', 'Povrće', 15::numeric, 1.4::numeric, 2.9::numeric, 0.2::numeric, 'g', 'seed'),
    ('Rukola', 'Sveže', 'Povrće', 25::numeric, 2.6::numeric, 3.7::numeric, 0.7::numeric, 'g', 'seed'),
    ('Kupus sveži', 'Sveže', 'Povrće', 25::numeric, 1.3::numeric, 5.8::numeric, 0.1::numeric, 'g', 'seed'),
    ('Kiseli kupus', 'Zimnica', 'Povrće', 19::numeric, 0.9::numeric, 4.3::numeric, 0.1::numeric, 'g', 'seed'),
    ('Šargarepa', 'Sveže', 'Povrće', 41::numeric, 0.9::numeric, 9.6::numeric, 0.2::numeric, 'g', 'seed'),
    ('Crni luk', 'Sveže', 'Povrće', 40::numeric, 1.1::numeric, 9.3::numeric, 0.1::numeric, 'g', 'seed'),
    ('Mladi luk', 'Sveže', 'Povrće', 32::numeric, 1.8::numeric, 7.3::numeric, 0.2::numeric, 'g', 'seed'),
    ('Beli luk', 'Sveže', 'Povrće', 149::numeric, 6.4::numeric, 33.1::numeric, 0.5::numeric, 'g', 'seed'),
    ('Praziluk', 'Sveže', 'Povrće', 61::numeric, 1.5::numeric, 14.2::numeric, 0.3::numeric, 'g', 'seed'),
    ('Batat (slatki krompir)', 'Sveže', 'Povrće', 86::numeric, 1.6::numeric, 20.1::numeric, 0.1::numeric, 'g', 'seed'),
    ('Brokoli', 'Sveže', 'Povrće', 34::numeric, 2.8::numeric, 6.6::numeric, 0.4::numeric, 'g', 'seed'),
    ('Karfiol', 'Sveže', 'Povrće', 25::numeric, 1.9::numeric, 5.0::numeric, 0.3::numeric, 'g', 'seed'),
    ('Spanać', 'Sveže', 'Povrće', 23::numeric, 2.9::numeric, 3.6::numeric, 0.4::numeric, 'g', 'seed'),
    ('Blitva', 'Sveže', 'Povrće', 19::numeric, 1.8::numeric, 3.7::numeric, 0.2::numeric, 'g', 'seed'),
    ('Tikvice', 'Sveže', 'Povrće', 17::numeric, 1.2::numeric, 3.1::numeric, 0.3::numeric, 'g', 'seed'),
    ('Patlidžan', 'Sveže', 'Povrće', 25::numeric, 1.0::numeric, 5.9::numeric, 0.2::numeric, 'g', 'seed'),
    ('Šampinjoni (pečurke)', 'Sveže', 'Povrće', 22::numeric, 3.1::numeric, 3.3::numeric, 0.3::numeric, 'g', 'seed'),
    ('Grašak (svež/smrznut)', 'Povrće', 'Povrće', 81::numeric, 5.4::numeric, 14.5::numeric, 0.4::numeric, 'g', 'seed'),
    ('Boranija', 'Povrće', 'Povrće', 31::numeric, 1.8::numeric, 7.0::numeric, 0.2::numeric, 'g', 'seed'),
    ('Kukuruz šećerac', 'Povrće', 'Povrće', 86::numeric, 3.3::numeric, 18.7::numeric, 1.4::numeric, 'g', 'seed'),
    ('Cvekla (kuvana)', 'Povrće', 'Povrće', 44::numeric, 1.7::numeric, 10.0::numeric, 0.2::numeric, 'g', 'seed'),
    ('Rotkvice', 'Sveže', 'Povrće', 16::numeric, 0.7::numeric, 3.4::numeric, 0.1::numeric, 'g', 'seed'),
    ('Celer (koren)', 'Sveže', 'Povrće', 42::numeric, 1.5::numeric, 9.2::numeric, 0.3::numeric, 'g', 'seed'),
    ('Bundeva', 'Sveže', 'Povrće', 26::numeric, 1.0::numeric, 6.5::numeric, 0.1::numeric, 'g', 'seed'),
    ('Masline (zelene/crne)', 'Zimnica', 'Povrće', 115::numeric, 0.8::numeric, 6.3::numeric, 10.7::numeric, 'g', 'seed'),
    ('Kiseli krastavci', 'Zimnica', 'Povrće', 12::numeric, 0.5::numeric, 2.4::numeric, 0.2::numeric, 'g', 'seed'),
    ('Ajvar (domaći)', 'Zimnica', 'Povrće', 125::numeric, 1.5::numeric, 12.0::numeric, 8.0::numeric, 'g', 'seed'),

    -- MESO I RIBA
    ('Pileći batak (bez kože)', 'Mesara', 'Meso i riba', 119::numeric, 19.7::numeric, 0::numeric, 3.9::numeric, 'g', 'seed'),
    ('Pileći karabatak (bez kože)', 'Mesara', 'Meso i riba', 121::numeric, 19.5::numeric, 0::numeric, 4.2::numeric, 'g', 'seed'),
    ('Pileća krilca (sa kožom)', 'Mesara', 'Meso i riba', 203::numeric, 18.3::numeric, 0::numeric, 14.0::numeric, 'g', 'seed'),
    ('Pileća džigerica', 'Mesara', 'Meso i riba', 119::numeric, 16.9::numeric, 0.7::numeric, 4.8::numeric, 'g', 'seed'),
    ('Ćureća prsa (sveža)', 'Mesara', 'Meso i riba', 107::numeric, 24.1::numeric, 0::numeric, 1.0::numeric, 'g', 'seed'),
    ('Juneći but (nemasni)', 'Mesara', 'Meso i riba', 135::numeric, 22.0::numeric, 0::numeric, 4.8::numeric, 'g', 'seed'),
    ('Juneći biftek', 'Mesara', 'Meso i riba', 143::numeric, 21.8::numeric, 0::numeric, 5.8::numeric, 'g', 'seed'),
    ('Juneći ramstek', 'Mesara', 'Meso i riba', 180::numeric, 20.5::numeric, 0::numeric, 10.5::numeric, 'g', 'seed'),
    ('Mleveno juneće meso (10% masti)', 'Mesara', 'Meso i riba', 176::numeric, 20.0::numeric, 0::numeric, 10.0::numeric, 'g', 'seed'),
    ('Mleveno mešano meso (juneće/svinjsko)', 'Mesara', 'Meso i riba', 225::numeric, 18.0::numeric, 0::numeric, 16.5::numeric, 'g', 'seed'),
    ('Teletina (but)', 'Mesara', 'Meso i riba', 117::numeric, 21.3::numeric, 0::numeric, 2.9::numeric, 'g', 'seed'),
    ('Svinjski file (biftek)', 'Mesara', 'Meso i riba', 120::numeric, 21.5::numeric, 0::numeric, 3.5::numeric, 'g', 'seed'),
    ('Svinjski but (krtina)', 'Mesara', 'Meso i riba', 143::numeric, 20.8::numeric, 0::numeric, 6.2::numeric, 'g', 'seed'),
    ('Svinjska krmenadla', 'Mesara', 'Meso i riba', 195::numeric, 19.5::numeric, 0::numeric, 12.8::numeric, 'g', 'seed'),
    ('Svinjski vrat', 'Mesara', 'Meso i riba', 245::numeric, 17.5::numeric, 0::numeric, 19.0::numeric, 'g', 'seed'),
    ('Ćevapi (roštilj)', 'Mesara', 'Meso i riba', 260::numeric, 17.0::numeric, 2.0::numeric, 20.0::numeric, 'g', 'seed'),
    ('Pljeskavica (roštilj)', 'Mesara', 'Meso i riba', 255::numeric, 17.5::numeric, 2.5::numeric, 19.0::numeric, 'g', 'seed'),
    ('Losos (sveži filet)', 'Ribarnica', 'Meso i riba', 208::numeric, 20.4::numeric, 0::numeric, 13.4::numeric, 'g', 'seed'),
    ('Pastrmka (sveža)', 'Ribarnica', 'Meso i riba', 141::numeric, 20.5::numeric, 0::numeric, 6.2::numeric, 'g', 'seed'),
    ('Oslić (filet)', 'Ribarnica', 'Meso i riba', 82::numeric, 17.8::numeric, 0::numeric, 0.9::numeric, 'g', 'seed'),
    ('Skuša (sveža)', 'Ribarnica', 'Meso i riba', 205::numeric, 18.6::numeric, 0::numeric, 13.9::numeric, 'g', 'seed'),
    ('Orada / Brancin', 'Ribarnica', 'Meso i riba', 115::numeric, 19.5::numeric, 0::numeric, 3.8::numeric, 'g', 'seed'),
    ('Tuna u sopstvenom soku (oceđena)', 'Riba', 'Meso i riba', 116::numeric, 25.5::numeric, 0::numeric, 0.8::numeric, 'g', 'seed'),
    ('Tuna u ulju (oceđena)', 'Riba', 'Meso i riba', 198::numeric, 29.1::numeric, 0::numeric, 8.2::numeric, 'g', 'seed'),
    ('Sardina u ulju (oceđena)', 'Riba', 'Meso i riba', 208::numeric, 24.6::numeric, 0::numeric, 11.5::numeric, 'g', 'seed'),
    ('Škampi / Kozice', 'Ribarnica', 'Meso i riba', 85::numeric, 20.1::numeric, 0.2::numeric, 0.5::numeric, 'g', 'seed'),

    -- DELIKATES I SUHOMESNATO
    ('Pileća prsa dimljena (delikates)', 'Delikates', 'Delikates', 105::numeric, 20.0::numeric, 1.5::numeric, 2.0::numeric, 'g', 'seed'),
    ('Ćureća prsa (delikates)', 'Delikates', 'Delikates', 102::numeric, 21.0::numeric, 1.5::numeric, 1.5::numeric, 'g', 'seed'),
    ('Praška šunka', 'Delikates', 'Delikates', 120::numeric, 18.5::numeric, 1.5::numeric, 4.2::numeric, 'g', 'seed'),
    ('Stišnjena šunka', 'Delikates', 'Delikates', 115::numeric, 17.0::numeric, 2.0::numeric, 4.0::numeric, 'g', 'seed'),
    ('Suva svinjska pečenica', 'Delikates', 'Delikates', 185::numeric, 28.0::numeric, 1.0::numeric, 7.5::numeric, 'g', 'seed'),
    ('Goveđa pršuta', 'Delikates', 'Delikates', 195::numeric, 31.0::numeric, 1.0::numeric, 7.0::numeric, 'g', 'seed'),
    ('Svinjska pršuta', 'Delikates', 'Delikates', 250::numeric, 27.0::numeric, 0.5::numeric, 15.5::numeric, 'g', 'seed'),
    ('Suvi vrat', 'Delikates', 'Delikates', 310::numeric, 23.0::numeric, 1.0::numeric, 24.0::numeric, 'g', 'seed'),
    ('Kulen', 'Delikates', 'Delikates', 385::numeric, 25.0::numeric, 1.5::numeric, 31.0::numeric, 'g', 'seed'),
    ('Čajna kobasica', 'Delikates', 'Delikates', 410::numeric, 23.0::numeric, 1.5::numeric, 35.0::numeric, 'g', 'seed'),
    ('Dimljena slanina (mesnata)', 'Delikates', 'Delikates', 390::numeric, 16.0::numeric, 1.0::numeric, 36.0::numeric, 'g', 'seed'),
    ('Viršle (pileće)', 'Delikates', 'Delikates', 215::numeric, 12.5::numeric, 2.5::numeric, 17.0::numeric, 'g', 'seed'),
    ('Viršle (svinjske)', 'Delikates', 'Delikates', 265::numeric, 12.0::numeric, 2.0::numeric, 23.0::numeric, 'g', 'seed'),
    ('Čvarci', 'Delikates', 'Delikates', 525::numeric, 36.0::numeric, 0::numeric, 42.0::numeric, 'g', 'seed'),

    -- MLEČNO I JAJA
    ('Belance (sirovo/kuvano)', 'Osnovno', 'Mlečno i jaja', 52::numeric, 10.9::numeric, 0.7::numeric, 0.2::numeric, 'g', 'seed'),
    ('Žumance', 'Osnovno', 'Mlečno i jaja', 322::numeric, 15.9::numeric, 3.6::numeric, 26.5::numeric, 'g', 'seed'),
    ('Mladi sir nemasni (0-2% mm)', 'Mlečna pijaca', 'Mlečno i jaja', 75::numeric, 12.5::numeric, 3.2::numeric, 1.2::numeric, 'g', 'seed'),
    ('Mladi sir domaći (punomasni)', 'Mlečna pijaca', 'Mlečno i jaja', 175::numeric, 13.5::numeric, 3.0::numeric, 12.0::numeric, 'g', 'seed'),
    ('Feta sir (kravlji)', 'Delikates', 'Mlečno i jaja', 264::numeric, 14.2::numeric, 4.1::numeric, 21.3::numeric, 'g', 'seed'),
    ('Kačkavalj (Edamer / Gauda)', 'Delikates', 'Mlečno i jaja', 356::numeric, 25.0::numeric, 1.5::numeric, 27.5::numeric, 'g', 'seed'),
    ('Mocarela', 'Delikates', 'Mlečno i jaja', 280::numeric, 22.0::numeric, 2.2::numeric, 20.0::numeric, 'g', 'seed'),
    ('Parmezan', 'Delikates', 'Mlečno i jaja', 420::numeric, 38.0::numeric, 3.2::numeric, 28.0::numeric, 'g', 'seed'),
    ('Kajmak (mladi)', 'Mlečna pijaca', 'Mlečno i jaja', 420::numeric, 4.5::numeric, 2.5::numeric, 43.0::numeric, 'g', 'seed'),
    ('Kisela pavlaka 20% mm', 'Mlečno', 'Mlečno i jaja', 206::numeric, 2.8::numeric, 3.6::numeric, 20.0::numeric, 'g', 'seed'),
    ('Kisela pavlaka 12% mm', 'Mlečno', 'Mlečno i jaja', 137::numeric, 3.0::numeric, 4.0::numeric, 12.0::numeric, 'g', 'seed'),
    ('Jogurt 2.8% mm', 'Mlečno', 'Mlečno i jaja', 57::numeric, 3.3::numeric, 4.5::numeric, 2.8::numeric, 'ml', 'seed'),
    ('Jogurt 1% mm', 'Mlečno', 'Mlečno i jaja', 42::numeric, 3.5::numeric, 4.7::numeric, 1.0::numeric, 'ml', 'seed'),
    ('Kefir 2.8% mm', 'Mlečno', 'Mlečno i jaja', 55::numeric, 3.2::numeric, 4.3::numeric, 2.8::numeric, 'ml', 'seed'),
    ('Mleko 1.5% mm', 'Mlečno', 'Mlečno i jaja', 46::numeric, 3.3::numeric, 4.8::numeric, 1.5::numeric, 'ml', 'seed'),
    ('Maslac (puter)', 'Mlečno', 'Mlečno i jaja', 717::numeric, 0.9::numeric, 0.1::numeric, 81.1::numeric, 'g', 'seed'),

    -- ŽITARICE, MAHUNARKE I PEKARA
    ('Pirinač integralni (suvi)', 'Žitarice', 'Žitarice i pekara', 362::numeric, 7.5::numeric, 76.2::numeric, 2.7::numeric, 'g', 'seed'),
    ('Pirinač kuvani (beli)', 'Žitarice', 'Žitarice i pekara', 130::numeric, 2.7::numeric, 28.2::numeric, 0.3::numeric, 'g', 'seed'),
    ('Testenina / Makarone (suve)', 'Žitarice', 'Žitarice i pekara', 355::numeric, 12.5::numeric, 71.0::numeric, 1.5::numeric, 'g', 'seed'),
    ('Testenina integralna (suva)', 'Žitarice', 'Žitarice i pekara', 348::numeric, 13.5::numeric, 66.0::numeric, 2.5::numeric, 'g', 'seed'),
    ('Kus-kus (suvi)', 'Žitarice', 'Žitarice i pekara', 376::numeric, 12.8::numeric, 77.4::numeric, 0.6::numeric, 'g', 'seed'),
    ('Kinoa (suva)', 'Žitarice', 'Žitarice i pekara', 368::numeric, 14.1::numeric, 64.2::numeric, 6.1::numeric, 'g', 'seed'),
    ('Heljda (suva)', 'Žitarice', 'Žitarice i pekara', 343::numeric, 13.3::numeric, 71.5::numeric, 3.4::numeric, 'g', 'seed'),
    ('Palenta (kukuruzni griz)', 'Žitarice', 'Žitarice i pekara', 360::numeric, 8.0::numeric, 77.0::numeric, 1.5::numeric, 'g', 'seed'),
    ('Pasulj (suvi)', 'Mahunarke', 'Žitarice i pekara', 333::numeric, 23.4::numeric, 60.3::numeric, 0.9::numeric, 'g', 'seed'),
    ('Pasulj (kuvani)', 'Mahunarke', 'Žitarice i pekara', 127::numeric, 8.7::numeric, 22.8::numeric, 0.5::numeric, 'g', 'seed'),
    ('Sočivo (suvo)', 'Mahunarke', 'Žitarice i pekara', 352::numeric, 24.6::numeric, 63.4::numeric, 1.1::numeric, 'g', 'seed'),
    ('Leblebija (kuvana)', 'Mahunarke', 'Žitarice i pekara', 164::numeric, 8.9::numeric, 27.4::numeric, 2.6::numeric, 'g', 'seed'),
    ('Hleb beli', 'Pekara', 'Žitarice i pekara', 265::numeric, 8.5::numeric, 51.0::numeric, 2.5::numeric, 'g', 'seed'),
    ('Hleb integralni / crni', 'Pekara', 'Žitarice i pekara', 247::numeric, 10.0::numeric, 44.0::numeric, 3.0::numeric, 'g', 'seed'),
    ('Somun / Lepinja', 'Pekara', 'Žitarice i pekara', 275::numeric, 9.0::numeric, 55.0::numeric, 1.5::numeric, 'g', 'seed'),
    ('Tortilja (pšenična)', 'Pekara', 'Žitarice i pekara', 305::numeric, 8.0::numeric, 51.0::numeric, 7.5::numeric, 'g', 'seed'),
    ('Pirinčane galete', 'Žitarice', 'Žitarice i pekara', 387::numeric, 8.2::numeric, 81.5::numeric, 2.8::numeric, 'g', 'seed'),
    ('Pšenično brašno (belo)', 'Osnovno', 'Žitarice i pekara', 364::numeric, 10.3::numeric, 76.3::numeric, 1.0::numeric, 'g', 'seed'),

    -- ORAŠASTI PLODOVI, SEMENKE I MASTI
    ('Badem (sirovi)', 'Rinfuz', 'Orašasti i masti', 579::numeric, 21.2::numeric, 21.6::numeric, 49.9::numeric, 'g', 'seed'),
    ('Orah', 'Rinfuz', 'Orašasti i masti', 654::numeric, 15.2::numeric, 13.7::numeric, 65.2::numeric, 'g', 'seed'),
    ('Lešnik', 'Rinfuz', 'Orašasti i masti', 628::numeric, 15.0::numeric, 16.7::numeric, 60.8::numeric, 'g', 'seed'),
    ('Kikiriki (pečeni neslani)', 'Rinfuz', 'Orašasti i masti', 585::numeric, 23.7::numeric, 21.5::numeric, 49.7::numeric, 'g', 'seed'),
    ('Indijski orah', 'Rinfuz', 'Orašasti i masti', 553::numeric, 18.2::numeric, 30.2::numeric, 43.9::numeric, 'g', 'seed'),
    ('Pistaći', 'Rinfuz', 'Orašasti i masti', 562::numeric, 20.2::numeric, 27.2::numeric, 45.3::numeric, 'g', 'seed'),
    ('Kikiriki puter (100% kikiriki)', 'Namaz', 'Orašasti i masti', 588::numeric, 25.1::numeric, 20.0::numeric, 50.4::numeric, 'g', 'seed'),
    ('Čia semenke', 'Rinfuz', 'Orašasti i masti', 486::numeric, 16.5::numeric, 42.1::numeric, 30.7::numeric, 'g', 'seed'),
    ('Laneno seme', 'Rinfuz', 'Orašasti i masti', 534::numeric, 18.3::numeric, 28.9::numeric, 42.2::numeric, 'g', 'seed'),
    ('Seme suncokreta (oljušteno)', 'Rinfuz', 'Orašasti i masti', 584::numeric, 20.8::numeric, 20.0::numeric, 51.5::numeric, 'g', 'seed'),
    ('Seme bundeve (golica)', 'Rinfuz', 'Orašasti i masti', 559::numeric, 30.2::numeric, 10.7::numeric, 49.1::numeric, 'g', 'seed'),
    ('Suncokretovo ulje', 'Osnovno', 'Orašasti i masti', 884::numeric, 0::numeric, 0::numeric, 100::numeric, 'ml', 'seed'),
    ('Kokosovo ulje', 'Osnovno', 'Orašasti i masti', 862::numeric, 0::numeric, 0::numeric, 100::numeric, 'ml', 'seed'),
    ('Svinjska mast', 'Osnovno', 'Orašasti i masti', 902::numeric, 0::numeric, 0::numeric, 100::numeric, 'g', 'seed'),

    -- OSTALO (Med, Humus, Kakao, Crna čokolada...)
    ('Med (prirodni)', 'Domaće', 'Ostalo', 304::numeric, 0.3::numeric, 82.4::numeric, 0::numeric, 'g', 'seed'),
    ('Humus', 'Delikates', 'Ostalo', 166::numeric, 7.9::numeric, 14.3::numeric, 9.6::numeric, 'g', 'seed'),
    ('Kakao prah (nezaslađeni)', 'Osnovno', 'Ostalo', 228::numeric, 19.6::numeric, 57.9::numeric, 13.7::numeric, 'g', 'seed'),
    ('Crna čokolada (70-85%)', 'Ostalo', 'Ostalo', 598::numeric, 7.8::numeric, 45.9::numeric, 42.6::numeric, 'g', 'seed'),
    ('Šećer (beli)', 'Osnovno', 'Ostalo', 387::numeric, 0::numeric, 100::numeric, 0::numeric, 'g', 'seed')
) as seed_data(name, brand, category, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, unit, source)
where not exists (
  select 1 from public.ingredients i where i.source = 'seed' and lower(i.name) = lower(seed_data.name)
);
