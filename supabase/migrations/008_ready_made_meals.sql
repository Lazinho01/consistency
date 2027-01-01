-- ============================================================================
-- Consistency - Migration 008: Ready-Made Dishes (Gotova jela) by Portion
-- Paste and run this script in: Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Expand ingredients.unit constraint to allow 'porcija' alongside 'g' and 'ml'
alter table public.ingredients
  drop constraint if exists ingredients_unit_check;

alter table public.ingredients
  add constraint ingredients_unit_check check (unit in ('g', 'ml', 'porcija'));

-- 2. Seed 60+ everyday Serbian ready-made dishes (values are PER 1 PORTION!)
insert into public.ingredients (name, brand, category, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, unit, source)
select * from (
  values
    -- KUVANA JELA I SUPE
    ('Pasulj čorbasti (bez mesa)', '1 tanjir (~350g)', 'Gotova jela', 340::numeric, 18::numeric, 48::numeric, 8::numeric, 'porcija', 'seed'),
    ('Pasulj sa slaninom / kobasicom', '1 tanjir (~380g)', 'Gotova jela', 520::numeric, 24::numeric, 46::numeric, 25::numeric, 'porcija', 'seed'),
    ('Prebranac (posni)', '1 porcija (~250g)', 'Gotova jela', 360::numeric, 16::numeric, 45::numeric, 12::numeric, 'porcija', 'seed'),
    ('Sarma (kupus i mleveno meso)', '2 komada (~280g)', 'Gotova jela', 410::numeric, 22::numeric, 24::numeric, 25::numeric, 'porcija', 'seed'),
    ('Punjena paprika', '2 komada (~350g)', 'Gotova jela', 430::numeric, 24::numeric, 32::numeric, 22::numeric, 'porcija', 'seed'),
    ('Musaka od krompira i mesa', '1 porcija (~300g)', 'Gotova jela', 460::numeric, 24::numeric, 36::numeric, 24::numeric, 'porcija', 'seed'),
    ('Juneći gulaš (bez priloga)', '1 tanjir (~300g)', 'Gotova jela', 390::numeric, 32::numeric, 16::numeric, 22::numeric, 'porcija', 'seed'),
    ('Gulaš sa pireom / testeninom', '1 porcija (~450g)', 'Gotova jela', 610::numeric, 36::numeric, 58::numeric, 25::numeric, 'porcija', 'seed'),
    ('Pileći paprikaš', '1 tanjir (~350g)', 'Gotova jela', 380::numeric, 30::numeric, 28::numeric, 16::numeric, 'porcija', 'seed'),
    ('Grašak sa piletinom (kuvani)', '1 tanjir (~350g)', 'Gotova jela', 340::numeric, 26::numeric, 34::numeric, 10::numeric, 'porcija', 'seed'),
    ('Boranija sa mesom', '1 tanjir (~350g)', 'Gotova jela', 310::numeric, 24::numeric, 22::numeric, 14::numeric, 'porcija', 'seed'),
    ('Slatki kupus sa mesom', '1 tanjir (~350g)', 'Gotova jela', 330::numeric, 24::numeric, 20::numeric, 17::numeric, 'porcija', 'seed'),
    ('Podvarak sa mesom', '1 porcija (~350g)', 'Gotova jela', 470::numeric, 26::numeric, 18::numeric, 32::numeric, 'porcija', 'seed'),
    ('Đuveč sa mesom i pirinčem', '1 porcija (~350g)', 'Gotova jela', 430::numeric, 24::numeric, 46::numeric, 16::numeric, 'porcija', 'seed'),
    ('Ćufte u paradajz sosu sa pireom', '1 porcija (~380g)', 'Gotova jela', 520::numeric, 26::numeric, 48::numeric, 24::numeric, 'porcija', 'seed'),
    ('Pilav sa piletinom', '1 porcija (~350g)', 'Gotova jela', 480::numeric, 30::numeric, 56::numeric, 14::numeric, 'porcija', 'seed'),
    ('Rižoto sa piletinom i povrćem', '1 porcija (~350g)', 'Gotova jela', 460::numeric, 28::numeric, 54::numeric, 14::numeric, 'porcija', 'seed'),
    ('Sataraš / Bećarac', '1 porcija (~250g)', 'Gotova jela', 190::numeric, 4::numeric, 18::numeric, 11::numeric, 'porcija', 'seed'),
    ('Pire krompir (prilog)', '1 porcija (~200g)', 'Gotova jela', 210::numeric, 4::numeric, 32::numeric, 7::numeric, 'porcija', 'seed'),
    ('Restovani krompir (prilog)', '1 porcija (~200g)', 'Gotova jela', 250::numeric, 4::numeric, 36::numeric, 10::numeric, 'porcija', 'seed'),
    ('Pileća supa sa rezancima', '1 tanjir (~300ml)', 'Gotova jela', 130::numeric, 9::numeric, 15::numeric, 3.5::numeric, 'porcija', 'seed'),
    ('Goveđa supa sa knedlama', '1 tanjir (~300ml)', 'Gotova jela', 170::numeric, 10::numeric, 18::numeric, 6::numeric, 'porcija', 'seed'),
    ('Teleća čorba', '1 tanjir (~300ml)', 'Gotova jela', 240::numeric, 16::numeric, 14::numeric, 13::numeric, 'porcija', 'seed'),
    ('Paradajz čorba', '1 tanjir (~300ml)', 'Gotova jela', 150::numeric, 4::numeric, 24::numeric, 4::numeric, 'porcija', 'seed'),
    ('Potaž od povrća', '1 tanjir (~300ml)', 'Gotova jela', 170::numeric, 5::numeric, 20::numeric, 7::numeric, 'porcija', 'seed'),

    -- JELA OD MESA, ROŠTILJ I PASTE
    ('Ćevapi u lepinji (mala — 5 kom)', '5 kom + lepinja', 'Gotova jela', 580::numeric, 30::numeric, 52::numeric, 27::numeric, 'porcija', 'seed'),
    ('Ćevapi u lepinji (velika — 10 kom)', '10 kom + lepinja', 'Gotova jela', 890::numeric, 52::numeric, 55::numeric, 50::numeric, 'porcija', 'seed'),
    ('Pljeskavica u lepinji (200g)', '1 kom + lepinja', 'Gotova jela', 780::numeric, 44::numeric, 54::numeric, 42::numeric, 'porcija', 'seed'),
    ('Gurmanska pljeskavica u lepinji', '1 kom + lepinja', 'Gotova jela', 920::numeric, 48::numeric, 55::numeric, 55::numeric, 'porcija', 'seed'),
    ('Punjena pljeskavica u lepinji', '1 kom + lepinja', 'Gotova jela', 900::numeric, 50::numeric, 54::numeric, 53::numeric, 'porcija', 'seed'),
    ('Pileće belo na žaru (porcija)', '1 porcija (~200g)', 'Gotova jela', 310::numeric, 54::numeric, 0::numeric, 9::numeric, 'porcija', 'seed'),
    ('Pileći batak na žaru (porcija)', '1 porcija (~200g)', 'Gotova jela', 350::numeric, 44::numeric, 0::numeric, 19::numeric, 'porcija', 'seed'),
    ('Pohovana piletina / Bečka šnicla', '1 porcija (~200g)', 'Gotova jela', 480::numeric, 38::numeric, 26::numeric, 24::numeric, 'porcija', 'seed'),
    ('Karađorđeva šnicla', '1 porcija (~300g)', 'Gotova jela', 780::numeric, 46::numeric, 32::numeric, 52::numeric, 'porcija', 'seed'),
    ('Pileći ražnjići (porcija)', '1 porcija (~200g)', 'Gotova jela', 320::numeric, 50::numeric, 2::numeric, 12::numeric, 'porcija', 'seed'),
    ('Svinjski ražnjići (porcija)', '1 porcija (~200g)', 'Gotova jela', 440::numeric, 42::numeric, 2::numeric, 29::numeric, 'porcija', 'seed'),
    ('Bela vešalica (porcija)', '1 porcija (~220g)', 'Gotova jela', 460::numeric, 46::numeric, 1::numeric, 30::numeric, 'porcija', 'seed'),
    ('Leskovačka / Pileća mućkalica', '1 porcija (~350g)', 'Gotova jela', 450::numeric, 38::numeric, 16::numeric, 26::numeric, 'porcija', 'seed'),
    ('Pečenje (praseće / jagnjeće)', '1 porcija (~200g)', 'Gotova jela', 560::numeric, 44::numeric, 0::numeric, 42::numeric, 'porcija', 'seed'),
    ('Špagete Bolognese', '1 tanjir (~350g)', 'Gotova jela', 540::numeric, 28::numeric, 62::numeric, 19::numeric, 'porcija', 'seed'),
    ('Pasta Karbonara', '1 tanjir (~350g)', 'Gotova jela', 650::numeric, 26::numeric, 60::numeric, 33::numeric, 'porcija', 'seed'),
    ('Lazanje sa mesom', '1 porcija (~320g)', 'Gotova jela', 560::numeric, 30::numeric, 46::numeric, 28::numeric, 'porcija', 'seed'),

    -- RIBA I OBROK SALATE
    ('Pastrmka na žaru (porcija)', '1 riba (~250g)', 'Gotova jela', 360::numeric, 48::numeric, 0::numeric, 18::numeric, 'porcija', 'seed'),
    ('Losos na žaru (porcija)', '1 filet (~180g)', 'Gotova jela', 390::numeric, 38::numeric, 0::numeric, 26::numeric, 'porcija', 'seed'),
    ('Riblja čorba', '1 tanjir (~300ml)', 'Gotova jela', 210::numeric, 20::numeric, 12::numeric, 9::numeric, 'porcija', 'seed'),
    ('Cezar salata sa piletinom', '1 porcija (~300g)', 'Gotova jela', 430::numeric, 32::numeric, 22::numeric, 24::numeric, 'porcija', 'seed'),
    ('Tuna salata sa povrćem', '1 porcija (~280g)', 'Gotova jela', 310::numeric, 30::numeric, 18::numeric, 12::numeric, 'porcija', 'seed'),
    ('Šopska salata', '1 porcija (~250g)', 'Gotova jela', 190::numeric, 8::numeric, 10::numeric, 13::numeric, 'porcija', 'seed'),
    ('Grčka salata', '1 porcija (~280g)', 'Gotova jela', 260::numeric, 9::numeric, 12::numeric, 20::numeric, 'porcija', 'seed'),

    -- DORUČAK, PEKARA I BRZA JELA
    ('Kajgana (3 jaja)', '3 jaja na ulju', 'Gotova jela', 310::numeric, 20::numeric, 2::numeric, 24::numeric, 'porcija', 'seed'),
    ('Omlet sa sirom i šunkom', '3 jaja + sir + šunka', 'Gotova jela', 420::numeric, 30::numeric, 3::numeric, 32::numeric, 'porcija', 'seed'),
    ('Prženice', '2 parčeta (~140g)', 'Gotova jela', 380::numeric, 14::numeric, 36::numeric, 20::numeric, 'porcija', 'seed'),
    ('Burek sa mesom (četvrtina)', '1 parče (~250g)', 'Gotova jela', 690::numeric, 24::numeric, 62::numeric, 38::numeric, 'porcija', 'seed'),
    ('Burek sa sirom (četvrtina)', '1 parče (~250g)', 'Gotova jela', 650::numeric, 22::numeric, 60::numeric, 36::numeric, 'porcija', 'seed'),
    ('Pita sa sirom / Gibanica', '1 parče (~180g)', 'Gotova jela', 440::numeric, 17::numeric, 38::numeric, 24::numeric, 'porcija', 'seed'),
    ('Proja sa sirom', '1 parče (~120g)', 'Gotova jela', 310::numeric, 10::numeric, 34::numeric, 14::numeric, 'porcija', 'seed'),
    ('Sendvič sa piletinom / šunkom', '1 sendvič (~220g)', 'Gotova jela', 440::numeric, 24::numeric, 48::numeric, 16::numeric, 'porcija', 'seed'),
    ('Tortilja sa piletinom i povrćem', '1 tortilja (~280g)', 'Gotova jela', 490::numeric, 34::numeric, 46::numeric, 18::numeric, 'porcija', 'seed'),
    ('Giros (pileći / svinjski)', '1 porcija', 'Gotova jela', 720::numeric, 38::numeric, 64::numeric, 34::numeric, 'porcija', 'seed'),
    ('Pica Kaprićoza (1 parče)', '1 parče (~150g)', 'Gotova jela', 380::numeric, 16::numeric, 44::numeric, 15::numeric, 'porcija', 'seed'),
    ('Pomfrit (prilog)', '1 porcija (~150g)', 'Gotova jela', 450::numeric, 5::numeric, 58::numeric, 22::numeric, 'porcija', 'seed'),
    ('Palačinka sa kremom i plazmom', '1 komad', 'Gotova jela', 430::numeric, 9::numeric, 56::numeric, 19::numeric, 'porcija', 'seed')
) as seed_data(name, brand, category, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, unit, source)
where not exists (
  select 1 from public.ingredients i where i.source = 'seed' and lower(i.name) = lower(seed_data.name)
);
