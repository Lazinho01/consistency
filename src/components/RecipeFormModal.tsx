import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { calcMacrosForAmount, round0, round1 } from '../lib/nutrition';
import type { Ingredient, RecipeWithIngredients } from '../types/database';

interface DraftItem {
  ingredient: Ingredient;
  grams: string;
}

interface RecipeFormModalProps {
  open: boolean;
  ingredients: Ingredient[];
  editing?: RecipeWithIngredients | null;
  onClose: () => void;
  onSaved: () => void;
}

export function RecipeFormModal({
  open,
  ingredients,
  editing = null,
  onClose,
  onSaved,
}: RecipeFormModalProps) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [servings, setServings] = useState('1');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<DraftItem[]>([]);
  const [pickerSearch, setPickerSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPickerSearch('');

    if (editing) {
      setName(editing.name);
      setServings(String(editing.servings));
      setNotes(editing.notes ?? '');
      setItems(
        editing.recipe_ingredients
          .filter((r) => Boolean(r.ingredient))
          .map((r) => ({
            ingredient: r.ingredient,
            grams: String(r.grams),
          }))
      );
    } else {
      setName('');
      setServings('1');
      setNotes('');
      setItems([]);
    }
  }, [open, editing]);

  const filteredPicker = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return ingredients.slice(0, 8);
    return ingredients
      .filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          (i.brand && i.brand.toLowerCase().includes(q))
      )
      .slice(0, 12);
  }, [ingredients, pickerSearch]);

  const totals = useMemo(() => {
    return items.reduce(
      (acc, item) => {
        const g = Number(item.grams.replace(',', '.')) || 0;
        const m = calcMacrosForAmount(item.ingredient, g);
        return {
          kcal: round1(acc.kcal + m.kcal),
          protein: round1(acc.protein + m.protein),
          carbs: round1(acc.carbs + m.carbs),
          fat: round1(acc.fat + m.fat),
          grams: round1(acc.grams + g),
        };
      },
      { kcal: 0, protein: 0, carbs: 0, fat: 0, grams: 0 }
    );
  }, [items]);

  const numServings = Math.max(Number(servings.replace(',', '.')) || 1, 0.1);

  if (!open) return null;

  const addIngredient = (ing: Ingredient) => {
    setItems((prev) => {
      if (prev.some((p) => p.ingredient.id === ing.id)) return prev;
      return [...prev, { ingredient: ing, grams: ing.unit === 'porcija' ? '1' : '100' }];
    });
    setPickerSearch('');
  };

  const updateGrams = (ingId: string, val: string) => {
    setItems((prev) =>
      prev.map((p) => (p.ingredient.id === ingId ? { ...p, grams: val } : p))
    );
  };

  const removeIngredient = (ingId: string) => {
    setItems((prev) => prev.filter((p) => p.ingredient.id !== ingId));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);

    if (!name.trim()) {
      setError('Unesi naziv obroka / recepta.');
      return;
    }
    if (items.length === 0) {
      setError('Dodaj bar jedan sastojak u recept.');
      return;
    }

    const parsedItems = items.map((item) => ({
      ingredient_id: item.ingredient.id,
      grams: Number(item.grams.replace(',', '.')),
    }));

    if (parsedItems.some((p) => !Number.isFinite(p.grams) || p.grams <= 0)) {
      setError('Sve gramaže moraju biti veće od 0.');
      return;
    }

    setSaving(true);
    try {
      let recipeId = editing?.id;

      if (editing && recipeId) {
        const { error: updErr } = await supabase
          .from('recipes')
          .update({
            name: name.trim(),
            servings: numServings,
            notes: notes.trim() || null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', recipeId);
        if (updErr) throw updErr;

        const { error: delErr } = await supabase
          .from('recipe_ingredients')
          .delete()
          .eq('recipe_id', recipeId);
        if (delErr) throw delErr;
      } else {
        const { data: created, error: insErr } = await supabase
          .from('recipes')
          .insert({
            user_id: user.id,
            name: name.trim(),
            servings: numServings,
            notes: notes.trim() || null,
          })
          .select('id')
          .single();
        if (insErr) throw insErr;
        recipeId = created.id as string;
      }

      const { error: itemsErr } = await supabase.from('recipe_ingredients').insert(
        parsedItems.map((p) => ({
          recipe_id: recipeId,
          ingredient_id: p.ingredient_id,
          grams: p.grams,
        }))
      );
      if (itemsErr) throw itemsErr;

      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri čuvanju recepta.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md h-[92dvh] sm:h-auto sm:max-h-[88dvh] bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl flex flex-col safe-bottom shadow-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div>
            <h3 className="font-semibold text-base">
              {editing ? 'Izmeni recept' : 'Novi obrok / recept'}
            </h3>
            <p className="text-xs text-slate-400">
              Sastavi obrok od sastojaka i računaj vrednosti automatski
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4">
          {error && (
            <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1">
              <label className="text-xs text-slate-400 pl-1">Naziv obroka *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="npr. Moja ovsena kaša"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-400 pl-1">Porcija</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                min="0.5"
                value={servings}
                onChange={(e) => setServings(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Live nutrition summary */}
          <div className="rounded-2xl bg-slate-950 border border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Po 1 porciji (ukupno {round0(totals.grams)}g)</span>
              <span className="text-emerald-400 font-semibold">
                {round0(totals.kcal / numServings)} kcal
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-slate-900 py-1.5">
                <span className="text-sky-400 font-semibold">
                  {round1(totals.protein / numServings)}g
                </span>{' '}
                <span className="text-slate-500">P</span>
              </div>
              <div className="rounded-xl bg-slate-900 py-1.5">
                <span className="text-amber-400 font-semibold">
                  {round1(totals.carbs / numServings)}g
                </span>{' '}
                <span className="text-slate-500">UH</span>
              </div>
              <div className="rounded-xl bg-slate-900 py-1.5">
                <span className="text-rose-400 font-semibold">
                  {round1(totals.fat / numServings)}g
                </span>{' '}
                <span className="text-slate-500">M</span>
              </div>
            </div>
          </div>

          {/* Selected ingredients */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-300 pl-1">
              Sastojci u obroku ({items.length})
            </p>
            {items.length === 0 ? (
              <p className="text-xs text-slate-500 rounded-2xl border border-dashed border-slate-800 p-3 text-center">
                Izaberi sastojke iz liste ispod da sastaviš recept.
              </p>
            ) : (
              <div className="space-y-2">
                {items.map((item) => {
                  const g = Number(item.grams.replace(',', '.')) || 0;
                  const m = calcMacrosForAmount(item.ingredient, g);
                  return (
                    <div
                      key={item.ingredient.id}
                      className="flex items-center gap-2 p-2.5 rounded-2xl bg-slate-950 border border-slate-800"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-100 truncate">
                          {item.ingredient.name}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {round0(m.kcal)} kcal · P {m.protein}g
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="1"
                          value={item.grams}
                          onChange={(e) => updateGrams(item.ingredient.id, e.target.value)}
                          className="w-20 px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-right text-sm text-white focus:outline-none focus:border-emerald-500"
                        />
                        <span className="text-xs text-slate-400 w-8">
                          {item.ingredient.unit === 'porcija' ? 'porc.' : item.ingredient.unit}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeIngredient(item.ingredient.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Ingredient picker */}
          <div className="space-y-2 pt-1">
            <label className="text-xs font-medium text-slate-300 pl-1">
              Dodaj sastojak iz kataloga
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Traži sastojak..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-0.5">
              {filteredPicker.map((ing) => {
                const alreadyAdded = items.some((i) => i.ingredient.id === ing.id);
                return (
                  <button
                    key={ing.id}
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => addIngredient(ing)}
                    className="w-full text-left px-3 py-2 rounded-xl bg-slate-950/60 hover:bg-slate-800/80 border border-slate-800/70 flex items-center justify-between gap-2 disabled:opacity-40 transition"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-200 truncate">{ing.name}</p>
                      <p className="text-[10px] text-slate-500">
                        {round0(ing.kcal_per_100g)}{' '}
                        {ing.unit === 'porcija' ? 'kcal / porcija' : `kcal / 100${ing.unit}`}
                      </p>
                    </div>
                    <Plus className="w-4 h-4 text-emerald-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-slate-400 pl-1">Beleška (opciono)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="npr. Skuvati 5 min na laganoj vatri"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {editing ? 'Sačuvaj izmene recepta' : 'Sačuvaj recept'}
          </button>
        </form>
      </div>
    </div>
  );
}
