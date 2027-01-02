import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  BookOpen,
  Edit3,
  Loader2,
  Plus,
  Search,
  Trash2,
  Users,
  Utensils,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { calcRecipeForServings, calcRecipeTotals, round0, round1 } from '../lib/nutrition';
import { lookupBarcodeOpenFoodFacts } from '../lib/openFoodFacts';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { IngredientFormModal } from '../components/IngredientFormModal';
import { RecipeFormModal } from '../components/RecipeFormModal';
import {
  INGREDIENT_CATEGORIES,
  type Ingredient,
  type OpenFoodFactsProduct,
  type RecipeWithIngredients,
} from '../types/database';

export function FoodPage() {
  const { user } = useAuth();
  const [subTab, setSubTab] = useState<'ingredients' | 'recipes'>('ingredients');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Sve');
  const [loading, setLoading] = useState(true);

  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [recipes, setRecipes] = useState<RecipeWithIngredients[]>([]);

  // Modals
  const [scannerOpen, setScannerOpen] = useState(false);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [ingredientModal, setIngredientModal] = useState<{
    open: boolean;
    editing?: Ingredient | null;
    barcode?: string | null;
    off?: OpenFoodFactsProduct | null;
    notice?: string | null;
  }>({ open: false });

  const [recipeModal, setRecipeModal] = useState<{
    open: boolean;
    editing?: RecipeWithIngredients | null;
  }>({ open: false });

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [ingRes, recRes] = await Promise.all([
        supabase.from('ingredients').select('*').order('name', { ascending: true }),
        supabase
          .from('recipes')
          .select('*, recipe_ingredients(*, ingredient:ingredients(*))')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
      ]);

      if (ingRes.data) setIngredients(ingRes.data as Ingredient[]);
      if (recRes.data) setRecipes(recRes.data as unknown as RecipeWithIngredients[]);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredIngredients = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ingredients.filter((i) => {
      const catMatch =
        selectedCategory === 'Sve' || (i.category || 'Ostalo') === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        (i.brand && i.brand.toLowerCase().includes(q)) ||
        (i.category && i.category.toLowerCase().includes(q)) ||
        (i.barcode && i.barcode.includes(q))
      );
    });
  }, [ingredients, query, selectedCategory]);

  const filteredRecipes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return recipes;
    return recipes.filter((r) => r.name.toLowerCase().includes(q));
  }, [recipes, query]);

  const handleBarcodeDetected = async (barcode: string) => {
    setScannerOpen(false);
    setBarcodeLoading(true);
    setStatusBanner(null);

    try {
      const { data: existing } = await supabase
        .from('ingredients')
        .select('*')
        .eq('barcode', barcode)
        .maybeSingle();

      if (existing) {
        const ing = existing as Ingredient;
        setSubTab('ingredients');
        setQuery(ing.name);
        setStatusBanner(`Proizvod "${ing.name}" već postoji u zajedničkom katalogu.`);
        return;
      }

      const offProduct = await lookupBarcodeOpenFoodFacts(barcode);
      if (offProduct) {
        setIngredientModal({
          open: true,
          off: offProduct,
          notice:
            'Pronađeno na Open Food Facts! Proveri nutritivne vrednosti i sačuvaj u zajednički katalog.',
        });
      } else {
        setIngredientModal({
          open: true,
          barcode,
          notice: `Barkod ${barcode} nije u Open Food Facts bazi. Unesi nutritivne vrednosti jednom i biće dostupan svima!`,
        });
      }
    } finally {
      setBarcodeLoading(false);
    }
  };

  const handleDeleteIngredient = async (ing: Ingredient) => {
    if (!window.confirm(`Obrisati sastojak "${ing.name}" iz kataloga?`)) return;
    const { error } = await supabase.from('ingredients').delete().eq('id', ing.id);
    if (!error) {
      setIngredients((prev) => prev.filter((i) => i.id !== ing.id));
    }
  };

  const handleDeleteRecipe = async (rec: RecipeWithIngredients) => {
    if (!window.confirm(`Obrisati recept "${rec.name}"?`)) return;
    const { error } = await supabase.from('recipes').delete().eq('id', rec.id);
    if (!error) {
      setRecipes((prev) => prev.filter((r) => r.id !== rec.id));
    }
  };

  return (
    <div className="space-y-4">
      <header className="pt-1 flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Hrana i Recepti</h1>
          <p className="text-xs text-slate-400">
            Zajednički katalog namirnica i tvoji sopstveni obroci
          </p>
        </div>
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="px-3.5 py-2.5 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 text-xs font-semibold flex items-center gap-1.5 shrink-0 transition"
        >
          <Barcode className="w-4 h-4" /> Skeniraj
        </button>
      </header>

      {/* Segmented switcher */}
      <div className="grid grid-cols-2 bg-slate-900 p-1 rounded-2xl border border-slate-800">
        <button
          type="button"
          onClick={() => setSubTab('ingredients')}
          className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
            subTab === 'ingredients' ? 'bg-slate-800 text-white shadow' : 'text-slate-400'
          }`}
        >
          <Utensils className="w-3.5 h-3.5" /> Sastojci ({ingredients.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('recipes')}
          className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
            subTab === 'recipes' ? 'bg-slate-800 text-white shadow' : 'text-slate-400'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" /> Moji recepti ({recipes.length})
        </button>
      </div>

      {/* Search + Primary Action */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              subTab === 'ingredients'
                ? 'Traži po nazivu, brendu ili barkodu...'
                : 'Pretraži svoje recepte...'
            }
            className="w-full pl-10 pr-3 py-2.5 rounded-2xl bg-slate-900 border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <button
          type="button"
          onClick={() =>
            subTab === 'ingredients'
              ? setIngredientModal({ open: true })
              : setRecipeModal({ open: true })
          }
          className="px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1 shrink-0 transition"
        >
          <Plus className="w-4 h-4" />
          {subTab === 'ingredients' ? 'Sastojak' : 'Recept'}
        </button>
      </div>

      {/* Category filter chips (Ingredients tab) */}
      {subTab === 'ingredients' && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
          {['Sve', ...INGREDIENT_CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition ${
                selectedCategory === cat
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {barcodeLoading && (
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 flex items-center justify-center gap-2 text-xs text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
          Pretraga barkoda u katalogu i Open Food Facts bazi...
        </div>
      )}

      {statusBanner && (
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center justify-between gap-2">
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-emerald-400 underline shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
        </div>
      ) : subTab === 'ingredients' ? (
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 px-1">
            <Users className="w-3.5 h-3.5 text-emerald-400" />
            Svi sastojci koje dodaš odmah su vidljivi svim korisnicima aplikacije.
          </div>

          {filteredIngredients.length === 0 ? (
            <div className="rounded-3xl bg-slate-900/60 border border-slate-800 p-8 text-center text-xs text-slate-500">
              Nema pronađenih sastojaka. Dodaj novi sastojak ili skeniraj barkod!
            </div>
          ) : (
            filteredIngredients.map((ing) => {
              const isMine = ing.created_by === user?.id;
              return (
                <div
                  key={ing.id}
                  className="rounded-2xl bg-slate-900/75 border border-slate-800/80 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <p className="font-semibold text-sm text-slate-100 truncate">{ing.name}</p>
                      {ing.category && ing.category !== 'Ostalo' && (
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-[10px] text-emerald-400 shrink-0">
                          {ing.category}
                        </span>
                      )}
                      {ing.unit !== 'porcija' && Number(ing.piece_grams) > 0 && (
                        <span className="px-1.5 py-0.5 rounded-md bg-cyan-500/10 text-[10px] text-cyan-300 shrink-0">
                          1 {ing.piece_label || 'kom'} ≈ {Number(ing.piece_grams)}
                          {ing.unit}
                        </span>
                      )}
                      {ing.barcode && (
                        <span className="px-1.5 py-0.5 rounded-md bg-slate-800 text-[10px] text-slate-400 shrink-0">
                          barkod
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 truncate">
                      {ing.brand ? `${ing.brand} · ` : ''}
                      <span className="text-sky-400">P {ing.protein_per_100g}g</span> ·{' '}
                      <span className="text-amber-400">UH {ing.carbs_per_100g}g</span> ·{' '}
                      <span className="text-rose-400">M {ing.fat_per_100g}g</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <p className="text-sm font-bold text-emerald-400">
                        {round0(Number(ing.kcal_per_100g))}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {ing.unit === 'porcija' ? 'kcal/porcija' : `kcal/100${ing.unit}`}
                      </p>
                    </div>
                    {isMine && (
                      <div className="flex items-center gap-1 pl-1 border-l border-slate-800">
                        <button
                          type="button"
                          onClick={() => setIngredientModal({ open: true, editing: ing })}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                          aria-label="Izmeni sastojak"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteIngredient(ing)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                          aria-label="Obriši sastojak"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRecipes.length === 0 ? (
            <div className="rounded-3xl bg-slate-900/60 border border-slate-800 p-8 text-center space-y-3">
              <p className="text-sm text-slate-300 font-medium">Još nemaš sačuvane obroke</p>
              <p className="text-xs text-slate-500">
                Napravi svoj omiljeni doručak ili ručak od sastojaka i dodaj ga u dnevnik jednim klikom.
              </p>
              <button
                type="button"
                onClick={() => setRecipeModal({ open: true })}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-xs"
              >
                + Napravi prvi recept
              </button>
            </div>
          ) : (
            filteredRecipes.map((rec) => {
              const totals = calcRecipeTotals(rec);
              const perServing = calcRecipeForServings(rec, 1);
              return (
                <div
                  key={rec.id}
                  className="rounded-3xl bg-slate-900/75 border border-slate-800/80 p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-base text-slate-100 truncate">{rec.name}</h3>
                      <p className="text-xs text-slate-400">
                        {rec.servings} {Number(rec.servings) === 1 ? 'porcija' : 'porcije'} · ukupno{' '}
                        {round0(totals.totalGrams)}g
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setRecipeModal({ open: true, editing: rec })}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                        aria-label="Izmeni recept"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRecipe(rec)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                        aria-label="Obriši recept"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Per serving macros */}
                  <div className="grid grid-cols-4 gap-2 rounded-2xl bg-slate-950 border border-slate-800/80 p-2.5 text-center text-xs">
                    <div>
                      <p className="text-[10px] text-slate-500">Kcal/porc</p>
                      <p className="font-bold text-emerald-400">{round0(perServing.kcal)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Proteini</p>
                      <p className="font-bold text-sky-400">{round1(perServing.protein)}g</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">UH</p>
                      <p className="font-bold text-amber-400">{round1(perServing.carbs)}g</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Masti</p>
                      <p className="font-bold text-rose-400">{round1(perServing.fat)}g</p>
                    </div>
                  </div>

                  {/* Ingredient pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {rec.recipe_ingredients.map((ri) => (
                      <span
                        key={ri.id}
                        className="px-2 py-0.5 rounded-lg bg-slate-800/80 text-[11px] text-slate-300"
                      >
                        {ri.ingredient?.name ?? 'Sastojak'} ({ri.grams}
                        {ri.ingredient?.unit ?? 'g'})
                      </span>
                    ))}
                  </div>

                  {rec.notes && <p className="text-xs text-slate-400 italic">{rec.notes}</p>}
                </div>
              );
            })
          )}
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => void handleBarcodeDetected(code)}
      />

      <IngredientFormModal
        open={ingredientModal.open}
        editing={ingredientModal.editing}
        prefillBarcode={ingredientModal.barcode}
        prefillOff={ingredientModal.off}
        notice={ingredientModal.notice}
        onClose={() => setIngredientModal({ open: false })}
        onSaved={() => {
          setIngredientModal({ open: false });
          void loadAll();
        }}
      />

      <RecipeFormModal
        open={recipeModal.open}
        ingredients={ingredients}
        editing={recipeModal.editing}
        onClose={() => setRecipeModal({ open: false })}
        onSaved={() => void loadAll()}
      />
    </div>
  );
}
