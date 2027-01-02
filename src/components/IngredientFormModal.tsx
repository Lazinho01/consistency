import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import {
  INGREDIENT_CATEGORIES,
  type Ingredient,
  type IngredientSource,
  type IngredientUnit,
  type OpenFoodFactsProduct,
} from '../types/database';

interface IngredientFormModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (ingredient: Ingredient) => void;
  editing?: Ingredient | null;
  prefillBarcode?: string | null;
  prefillOff?: OpenFoodFactsProduct | null;
  notice?: string | null;
}

export function IngredientFormModal({
  open,
  onClose,
  onSaved,
  editing = null,
  prefillBarcode = null,
  prefillOff = null,
  notice = null,
}: IngredientFormModalProps) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState<string>('Ostalo');
  const [barcode, setBarcode] = useState('');
  const [unit, setUnit] = useState<IngredientUnit>('g');
  const [pieceGrams, setPieceGrams] = useState('');
  const [pieceLabel, setPieceLabel] = useState('kom');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (editing) {
      setName(editing.name);
      setBrand(editing.brand ?? '');
      setCategory(editing.category ?? 'Ostalo');
      setBarcode(editing.barcode ?? '');
      setUnit(editing.unit);
      setPieceGrams(editing.piece_grams ? String(editing.piece_grams) : '');
      setPieceLabel(editing.piece_label || 'kom');
      setKcal(String(editing.kcal_per_100g));
      setProtein(String(editing.protein_per_100g));
      setCarbs(String(editing.carbs_per_100g));
      setFat(String(editing.fat_per_100g));
    } else if (prefillOff) {
      setName(prefillOff.name);
      setBrand(prefillOff.brand ?? '');
      setCategory('Ostalo');
      setBarcode(prefillOff.barcode);
      setUnit(prefillOff.unit);
      setPieceGrams('');
      setPieceLabel('kom');
      setKcal(String(prefillOff.kcal_per_100g));
      setProtein(String(prefillOff.protein_per_100g));
      setCarbs(String(prefillOff.carbs_per_100g));
      setFat(String(prefillOff.fat_per_100g));
    } else {
      setName('');
      setBrand('');
      setCategory('Ostalo');
      setBarcode(prefillBarcode ?? '');
      setUnit('g');
      setPieceGrams('');
      setPieceLabel('kom');
      setKcal('');
      setProtein('0');
      setCarbs('0');
      setFat('0');
    }
  }, [open, editing, prefillOff, prefillBarcode]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);

    const parsedKcal = Number(kcal.replace(',', '.'));
    const parsedProtein = Number(protein.replace(',', '.') || 0);
    const parsedCarbs = Number(carbs.replace(',', '.') || 0);
    const parsedFat = Number(fat.replace(',', '.') || 0);

    if (!name.trim()) {
      setError('Unesi naziv sastojka.');
      return;
    }
    if (!Number.isFinite(parsedKcal) || parsedKcal < 0) {
      setError('Kalorije moraju biti validan broj >= 0.');
      return;
    }

    setSaving(true);
    try {
      const cleanBarcode = barcode.trim() || null;
      const parsedPiece =
        unit !== 'porcija' && pieceGrams.trim()
          ? Number(pieceGrams.replace(',', '.'))
          : null;
      const cleanPieceGrams =
        parsedPiece !== null && Number.isFinite(parsedPiece) && parsedPiece > 0
          ? parsedPiece
          : null;
      const cleanPieceLabel = cleanPieceGrams ? pieceLabel.trim() || 'kom' : null;
      const source: IngredientSource = editing
        ? editing.source
        : prefillOff
          ? 'openfoodfacts'
          : 'manual';

      if (editing) {
        const { data, error: updateErr } = await supabase
          .from('ingredients')
          .update({
            name: name.trim(),
            brand: brand.trim() || null,
            category,
            barcode: cleanBarcode,
            unit,
            piece_grams: cleanPieceGrams,
            piece_label: cleanPieceLabel,
            kcal_per_100g: parsedKcal,
            protein_per_100g: parsedProtein,
            carbs_per_100g: parsedCarbs,
            fat_per_100g: parsedFat,
          })
          .eq('id', editing.id)
          .select('*')
          .single();

        if (updateErr) throw updateErr;
        onSaved(data as Ingredient);
      } else {
        const { data, error: insertErr } = await supabase
          .from('ingredients')
          .insert({
            created_by: user.id,
            name: name.trim(),
            brand: brand.trim() || null,
            category,
            barcode: cleanBarcode,
            unit,
            piece_grams: cleanPieceGrams,
            piece_label: cleanPieceLabel,
            kcal_per_100g: parsedKcal,
            protein_per_100g: parsedProtein,
            carbs_per_100g: parsedCarbs,
            fat_per_100g: parsedFat,
            source,
          })
          .select('*')
          .single();

        if (insertErr) throw insertErr;
        onSaved(data as Ingredient);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Greška pri čuvanju sastojka.';
      if (msg.toLowerCase().includes('duplicate') || msg.toLowerCase().includes('unique')) {
        setError('Proizvod sa ovim barkodom već postoji u zajedničkom katalogu.');
      } else {
        setError(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 safe-bottom shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-base">
              {editing
                ? 'Izmeni sastojak'
                : prefillOff
                  ? 'Proveri pronađeni proizvod'
                  : 'Novi sastojak (zajednički katalog)'}
            </h3>
            <p className="text-xs text-slate-400">
              {unit === 'porcija'
                ? 'Nutritivne vrednosti za 1 porciju'
                : `Nutritivne vrednosti na 100${unit}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {notice && (
          <div className="rounded-2xl bg-cyan-500/10 border border-cyan-500/30 px-3.5 py-2.5 text-xs text-cyan-200">
            {notice}
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs text-slate-400 pl-1">Naziv *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="npr. Mladi sir, Jogurt Balans..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-slate-400 pl-1">
                {unit === 'porcija' ? 'Opis porcije (opciono)' : 'Brend (opciono)'}
              </label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder={unit === 'porcija' ? 'npr. 1 tanjir (~350g)' : 'npr. Imlek'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-slate-400 pl-1">Jedinica mere</label>
              <div className="grid grid-cols-3 bg-slate-950 p-1 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => setUnit('g')}
                  className={`py-1.5 rounded-lg text-xs font-medium transition ${
                    unit === 'g' ? 'bg-slate-800 text-white' : 'text-slate-400'
                  }`}
                >
                  g
                </button>
                <button
                  type="button"
                  onClick={() => setUnit('ml')}
                  className={`py-1.5 rounded-lg text-xs font-medium transition ${
                    unit === 'ml' ? 'bg-slate-800 text-white' : 'text-slate-400'
                  }`}
                >
                  ml
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUnit('porcija');
                    if (category === 'Ostalo') setCategory('Gotova jela');
                  }}
                  className={`py-1.5 rounded-lg text-xs font-medium transition ${
                    unit === 'porcija' ? 'bg-slate-800 text-white' : 'text-slate-400'
                  }`}
                >
                  porc.
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-slate-400 pl-1">Kategorija</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-emerald-500"
              >
                {INGREDIENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-400 pl-1">Barkod (opciono)</label>
              <input
                type="text"
                inputMode="numeric"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="EAN / UPC"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {unit !== 'porcija' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-slate-400 pl-1">
                  Težina 1 komada ({unit}, opciono)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0"
                  value={pieceGrams}
                  onChange={(e) => setPieceGrams(e.target.value)}
                  placeholder="npr. 60"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-slate-400 pl-1">Naziv jedinice</label>
                <select
                  value={pieceLabel}
                  onChange={(e) => setPieceLabel(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="kom">kom</option>
                  <option value="parče">parče</option>
                  <option value="kašika">kašika</option>
                  <option value="kašičica">kašičica</option>
                  <option value="merica">merica</option>
                  <option value="kockica">kockica</option>
                </select>
              </div>
            </div>
          )}

          <div className="pt-1">
            <p className="text-xs font-medium text-slate-300 mb-2 pl-1">
              {unit === 'porcija'
                ? 'Nutritivne vrednosti za 1 porciju'
                : `Nutritivne vrednosti na 100${unit}`}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-emerald-400 pl-1">Kalorije (kcal) *</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0"
                  required
                  value={kcal}
                  onChange={(e) => setKcal(e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-sky-400 pl-1">Proteini (g)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0"
                  value={protein}
                  onChange={(e) => setProtein(e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-amber-400 pl-1">Ugljeni hidrati (g)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0"
                  value={carbs}
                  onChange={(e) => setCarbs(e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-rose-400 pl-1">Masti (g)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0"
                  value={fat}
                  onChange={(e) => setFat(e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {editing ? 'Sačuvaj izmene' : 'Sačuvaj u zajednički katalog'}
          </button>
        </form>
      </div>
    </div>
  );
}
