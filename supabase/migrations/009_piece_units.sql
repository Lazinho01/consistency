-- ============================================================================
-- Consistency - Migration 009: Countable Units (kom, parče, kašika, merica)
-- Paste and run this script in: Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Add optional piece_grams (weight/ml of 1 countable unit) and piece_label
alter table public.ingredients
  add column if not exists piece_grams numeric(6, 2) check (piece_grams is null or piece_grams > 0),
  add column if not exists piece_label text;

-- 2. Populate accurate average weights for 55+ countable seed ingredients
-- Jaja i mlečno
update public.ingredients set piece_grams = 60,  piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Jaja (cela)');
update public.ingredients set piece_grams = 35,  piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Belance (sirovo/kuvano)');
update public.ingredients set piece_grams = 20,  piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Žumance');
update public.ingredients set piece_grams = 25,  piece_label = 'kašika' where source = 'seed' and lower(name) in (lower('Kisela pavlaka 20% mm'), lower('Kisela pavlaka 12% mm'), lower('Kajmak (mladi)'));
update public.ingredients set piece_grams = 15,  piece_label = 'kašika' where source = 'seed' and lower(name) = lower('Maslac (puter)');

-- Voće na komad
update public.ingredients set piece_grams = 120, piece_label = 'kom' where source = 'seed' and lower(name) = lower('Banana');
update public.ingredients set piece_grams = 180, piece_label = 'kom' where source = 'seed' and lower(name) in (lower('Jabuka'), lower('Kruška'));
update public.ingredients set piece_grams = 150, piece_label = 'kom' where source = 'seed' and lower(name) in (lower('Pomorandža'), lower('Breskva'), lower('Nar'), lower('Avokado'));
update public.ingredients set piece_grams = 140, piece_label = 'kom' where source = 'seed' and lower(name) = lower('Nektarina');
update public.ingredients set piece_grams = 85,  piece_label = 'kom' where source = 'seed' and lower(name) = lower('Mandarina');
update public.ingredients set piece_grams = 75,  piece_label = 'kom' where source = 'seed' and lower(name) = lower('Kivi');
update public.ingredients set piece_grams = 60,  piece_label = 'kom' where source = 'seed' and lower(name) = lower('Limun');
update public.ingredients set piece_grams = 240, piece_label = 'kom' where source = 'seed' and lower(name) = lower('Grejpfrut');
update public.ingredients set piece_grams = 200, piece_label = 'kom' where source = 'seed' and lower(name) = lower('Mango');
update public.ingredients set piece_grams = 50,  piece_label = 'kom' where source = 'seed' and lower(name) = lower('Smokva sveža');
update public.ingredients set piece_grams = 45,  piece_label = 'kom' where source = 'seed' and lower(name) = lower('Šljiva');
update public.ingredients set piece_grams = 40,  piece_label = 'kom' where source = 'seed' and lower(name) = lower('Kajsija');
update public.ingredients set piece_grams = 12,  piece_label = 'kom' where source = 'seed' and lower(name) = lower('Urme (suve)');
update public.ingredients set piece_grams = 10,  piece_label = 'kom' where source = 'seed' and lower(name) = lower('Suve šljive');

-- Povrće na komad / kašiku
update public.ingredients set piece_grams = 130, piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Paradajz');
update public.ingredients set piece_grams = 15,  piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Čeri paradajz');
update public.ingredients set piece_grams = 200, piece_label = 'kom'    where source = 'seed' and lower(name) in (lower('Krastavac'), lower('Batat (slatki krompir)'), lower('Tikvice'));
update public.ingredients set piece_grams = 150, piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Paprika (crvena/žuta)');
update public.ingredients set piece_grams = 120, piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Paprika zelena (babura)');
update public.ingredients set piece_grams = 70,  piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Šargarepa');
update public.ingredients set piece_grams = 100, piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Crni luk');
update public.ingredients set piece_grams = 20,  piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Mladi luk');
update public.ingredients set piece_grams = 170, piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Krompir (sirovi)');
update public.ingredients set piece_grams = 30,  piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Kiseli krastavci');
update public.ingredients set piece_grams = 25,  piece_label = 'kašika' where source = 'seed' and lower(name) = lower('Ajvar (domaći)');

-- Pekara, žitarice i suplementi
update public.ingredients set piece_grams = 35,  piece_label = 'parče'  where source = 'seed' and lower(name) in (lower('Hleb beli'), lower('Hleb integralni / crni'));
update public.ingredients set piece_grams = 150, piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Somun / Lepinja');
update public.ingredients set piece_grams = 60,  piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Tortilja (pšenična)');
update public.ingredients set piece_grams = 9,   piece_label = 'kom'    where source = 'seed' and lower(name) = lower('Pirinčane galete');
update public.ingredients set piece_grams = 30,  piece_label = 'merica' where source = 'seed' and lower(name) = lower('Whey protein (prosečan)');

-- Meso i delikates na komad
update public.ingredients set piece_grams = 50,  piece_label = 'kom' where source = 'seed' and lower(name) in (lower('Viršle (pileće)'), lower('Viršle (svinjske)'));
update public.ingredients set piece_grams = 30,  piece_label = 'kom' where source = 'seed' and lower(name) = lower('Ćevapi (roštilj)');
update public.ingredients set piece_grams = 200, piece_label = 'kom' where source = 'seed' and lower(name) = lower('Pljeskavica (roštilj)');
update public.ingredients set piece_grams = 90,  piece_label = 'kom' where source = 'seed' and lower(name) = lower('Pileća krilca (sa kožom)');
update public.ingredients set piece_grams = 130, piece_label = 'kom' where source = 'seed' and lower(name) = lower('Pileći batak (bez kože)');

-- Ulja, semenke, namazi i ostalo
update public.ingredients set piece_grams = 10,  piece_label = 'kašika'  where source = 'seed' and lower(name) in (lower('Maslinovo ulje'), lower('Suncokretovo ulje'), lower('Kokosovo ulje'));
update public.ingredients set piece_grams = 16,  piece_label = 'kašika'  where source = 'seed' and lower(name) = lower('Kikiriki puter (100% kikiriki)');
update public.ingredients set piece_grams = 15,  piece_label = 'kašika'  where source = 'seed' and lower(name) = lower('Med (prirodni)');
update public.ingredients set piece_grams = 25,  piece_label = 'kašika'  where source = 'seed' and lower(name) = lower('Humus');
update public.ingredients set piece_grams = 12,  piece_label = 'kašika'  where source = 'seed' and lower(name) = lower('Čia semenke');
update public.ingredients set piece_grams = 10,  piece_label = 'kašika'  where source = 'seed' and lower(name) = lower('Laneno seme');
update public.ingredients set piece_grams = 10,  piece_label = 'kockica' where source = 'seed' and lower(name) = lower('Crna čokolada (70-85%)');
update public.ingredients set piece_grams = 5,   piece_label = 'kašičica' where source = 'seed' and lower(name) = lower('Šećer (beli)');
