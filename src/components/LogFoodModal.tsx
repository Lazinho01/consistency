import { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  BookOpen,
  Check,
  Loader2,
  Plus,
  Search,
  Utensils,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import {
  calcMacrosForAmount,
  calcRecipeForServings,
  calcRecipeTotals,
  MEAL_TYPE_LABELS,
  MEAL_TYPES,
  round0,
} from '../lib/nutrition';
import { lookupBarcodeOpenFoodFacts } from '../lib/openFoodFacts';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { IngredientFormModal } from './IngredientFormModal';
import {
  INGREDIENT_CATEGORIES,
  type Ingredient,
  type MealType,
  type OpenFoodFactsProduct,
  type RecipeWithIngredients,
} from '../types/database';

interface LogFoodModalProps {
  open: boolean;
  dateISO: string;
  initialMealType: MealType;
  onClose: () => void;
  onLogged: () => void;
}

export function LogFoodModal({
  open,
  dateISO,
  initialMealType,
  onClose,
  onLogged,
}: LogFoodModalProps) {
  const { user } = useAuth();
  const [tab, setTab] = useState<'ingredients' | 'recipes'>('ingredients');
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Sve');
  const [loading, setLoading] = useState(false);

  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [recipes, setRecipes] = useState<RecipeWithIngredients[]>([]);

  const [selectedIngredient, setSelectedIngredient] = useState<Ingredient | null>(null);
  const [selectedRecipe, setSelectedRecipe] = useState<RecipeWithIngredients | null>(null);
  const [amountInput, setAmountInput] = useState('100');
  const [usePieceMode, setUsePieceMode] = useState(false);
  const [saving, setSaving] = useState(false);

  // Barcode & new ingredient workflow
  const [scannerOpen, setScannerOpen] = useState(false);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeMsg, setBarcodeMsg] = useState<string | null>(null);
  const [newIngredientModal, setNewIngredientModal] = useState<{
    open: boolean;
    barcode?: string | null;
    off?: OpenFoodFactsProduct | null;
    notice?: string | null;
  }>({ open: false });

  useEffect(() => {
    if (!open || !user) return;
    setMealType(initialMealType);
    setSelectedIngredient(null);
    setSelectedRecipe(null);
    setQuery('');
    setSelectedCategory('Sve');
    setBarcodeMsg(null);

    const loadData = async () => {
      setLoading(true);
      try {
        const [ingRes, recRes] = await Promise.all([
          supabase.from('ingredients').select('*').order('name', { ascending: true }),
          supabase
            .from('recipes')
            .select('*, recipe_ingredients(*, ingredient:ingredients(*))')
            .eq('user_id', user.id)
            .order('name', { ascending: true }),
        ]);

        if (ingRes.data) setIngredients(ingRes.data as Ingredient[]);
        if (recRes.data) setRecipes(recRes.data as unknown as RecipeWithIngredients[]);
      } finally {
        setLoading(false);
      }
    };

    void loadData();
  }, [open, user, initialMealType]);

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

  const selectIngredient = (ing: Ingredient) => {
    setSelectedRecipe(null);
    setSelectedIngredient(ing);
    const hasPiece = ing.unit !== 'porcija' && Number(ing.piece_grams) > 0;
    setUsePieceMode(hasPiece);
    setAmountInput(ing.unit === 'porcija' || hasPiece ? '1' : '100');
  };

  const handleBarcodeDetected = async (barcode: string) => {
    setScannerOpen(false);
    setBarcodeLoading(true);
    setBarcodeMsg(null);

    try {
      // 1. Check shared Supabase catalog first
      const { data: existing } = await supabase
        .from('ingredients')
        .select('*')
        .eq('barcode', barcode)
        .maybeSingle();

      if (existing) {
        const ing = existing as Ingredient;
        selectIngredient(ing);
        setBarcodeMsg(`Pronađeno u zajedničkom katalogu: ${ing.name}`);
        return;
      }

      // 2. Query Open Food Facts API
      const offProduct = await lookupBarcodeOpenFoodFacts(barcode);
      if (offProduct) {
        setNewIngredientModal({
          open: true,
          off: offProduct,
          notice: 'Proizvod je pronađen preko Open Food Facts! Proveri vrednosti i sačuvaj ga u katalog.',
        });
      } else {
        setNewIngredientModal({
          open: true,
          barcode,
          notice: `Barkod ${barcode} nije pronađen u Open Food Facts bazi. Unesi ga jednom i biće zapamćen za sve korisnike!`,
        });
      }
    } finally {
      setBarcodeLoading(false);
    }
  };

  const handleLogIngredient = async () => {
    if (!user || !selectedIngredient) return;
    const amount = Number(amountInput.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) return;

    const isPortion = selectedIngredient.unit === 'porcija';
    const hasPiece = !isPortion && Number(selectedIngredient.piece_grams) > 0;
    const isPiece = hasPiece && usePieceMode;
    const effectiveAmount = isPiece
      ? amount * Number(selectedIngredient.piece_grams)
      : amount;

    const macros = calcMacrosForAmount(selectedIngredient, effectiveAmount);
    const pieceLabel = selectedIngredient.piece_label || 'kom';

    setSaving(true);
    try {
      const { error } = await supabase.from('food_logs').insert({
        user_id: user.id,
        logged_date: dateISO,
        meal_type: mealType,
        ingredient_id: selectedIngredient.id,
        item_name: selectedIngredient.brand && !isPortion
          ? `${selectedIngredient.name} (${selectedIngredient.brand})`
          : selectedIngredient.name,
        amount,
        unit: isPortion
          ? amount === 1
            ? 'porcija'
            : 'porc.'
          : isPiece
            ? pieceLabel
            : selectedIngredient.unit,
        kcal: macros.kcal,
        protein: macros.protein,
        carbs: macros.carbs,
        fat: macros.fat,
      });
      if (!error) {
        onLogged();
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleLogRecipe = async () => {
    if (!user || !selectedRecipe) return;
    const servings = Number(amountInput.replace(',', '.'));
    if (!Number.isFinite(servings) || servings <= 0) return;

    const macros = calcRecipeForServings(selectedRecipe, servings);
    setSaving(true);
    try {
      const { error } = await supabase.from('food_logs').insert({
        user_id: user.id,
        logged_date: dateISO,
        meal_type: mealType,
        recipe_id: selectedRecipe.id,
        item_name: selectedRecipe.name,
        amount: servings,
        unit: servings === 1 ? 'porcija' : 'porc.',
        kcal: macros.kcal,
        protein: macros.protein,
        carbs: macros.carbs,
        fat: macros.fat,
      });
      if (!error) {
        onLogged();
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const parsedInputNum = Number(amountInput.replace(',', '.')) || 0;
  const selectedHasPiece = Boolean(
    selectedIngredient &&
      selectedIngredient.unit !== 'porcija' &&
      Number(selectedIngredient.piece_grams) > 0
  );
  const activePieceMode = selectedHasPiece && usePieceMode;
  const activePieceLabel = selectedIngredient?.piece_label || 'kom';

  const previewMacros = selectedIngredient
    ? calcMacrosForAmount(
        selectedIngredient,
        activePieceMode
          ? parsedInputNum * Number(selectedIngredient.piece_grams)
          : parsedInputNum
      )
    : selectedRecipe
      ? calcRecipeForServings(selectedRecipe, parsedInputNum)
      : null;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div className="w-full max-w-md h-[88dvh] sm:h-auto sm:max-h-[85dvh] bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl flex flex-col safe-bottom shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="p-4 border-b border-slate-800 space-y-3 shrink-0">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-base">Dodaj u dnevnik</h3>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Meal type selector */}
            <div className="grid grid-cols-4 gap-1.5">
              {MEAL_TYPES.map((mt) => (
                <button
                  key={mt}
                  type="button"
                  onClick={() => setMealType(mt)}
                  className={`py-1.5 rounded-xl text-xs font-medium transition ${
                    mealType === mt
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'bg-slate-950 text-slate-400 border border-slate-800'
                  }`}
                >
                  {MEAL_TYPE_LABELS[mt]}
                </button>
              ))}
            </div>

            {/* Detail view vs Browse view */}
            {!selectedIngredient && !selectedRecipe && (
              <>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={tab === 'ingredients' ? 'Pretraži sastojke...' : 'Pretraži recepte...'}
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="px-3.5 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 flex items-center gap-1.5 text-xs font-semibold shrink-0"
                    title="Skeniraj barkod"
                  >
                    <Barcode className="w-4 h-4" />
                    Barkod
                  </button>
                </div>

                <div className="grid grid-cols-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setTab('ingredients')}
                    className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                      tab === 'ingredients' ? 'bg-slate-800 text-white' : 'text-slate-400'
                    }`}
                  >
                    <Utensils className="w-3.5 h-3.5" /> Sastojci ({ingredients.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('recipes')}
                    className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                      tab === 'recipes' ? 'bg-slate-800 text-white' : 'text-slate-400'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" /> Moji recepti ({recipes.length})
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {barcodeLoading && (
              <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 flex items-center justify-center gap-2 text-sm text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                Pretraga barkoda (katalog + Open Food Facts)...
              </div>
            )}

            {barcodeMsg && (
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2 text-xs text-emerald-300">
                {barcodeMsg}
              </div>
            )}

            {selectedIngredient || selectedRecipe ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-emerald-400 font-medium">
                      {selectedIngredient ? 'Sastojak' : 'Moj recept'}
                    </p>
                    <h4 className="text-lg font-bold">
                      {selectedIngredient ? selectedIngredient.name : selectedRecipe?.name}
                    </h4>
                    {selectedIngredient?.brand && (
                      <p className="text-xs text-slate-400">{selectedIngredient.brand}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIngredient(null);
                      setSelectedRecipe(null);
                      setBarcodeMsg(null);
                    }}
                    className="text-xs text-slate-400 hover:text-white underline"
                  >
                    Promeni
                  </button>
                </div>

                {/* Piece vs Grams toggle for countable ingredients */}
                {selectedIngredient && selectedHasPiece && (
                  <div className="grid grid-cols-2 bg-slate-950 p-1 rounded-2xl border border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setUsePieceMode(true);
                        setAmountInput('1');
                      }}
                      className={`py-2 rounded-xl text-xs font-semibold transition ${
                        usePieceMode
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Na {activePieceLabel} (≈{Number(selectedIngredient.piece_grams)}
                      {selectedIngredient.unit})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUsePieceMode(false);
                        setAmountInput('100');
                      }}
                      className={`py-2 rounded-xl text-xs font-semibold transition ${
                        !usePieceMode
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      U {selectedIngredient.unit === 'ml' ? 'ml' : 'gramima'} ({selectedIngredient.unit})
                    </button>
                  </div>
                )}

                {/* Quantity input */}
                <div className="space-y-2">
                  <label className="text-xs text-slate-400">
                    {selectedIngredient
                      ? selectedIngredient.unit === 'porcija'
                        ? `Broj porcija${selectedIngredient.brand ? ` (${selectedIngredient.brand})` : ''}`
                        : activePieceMode
                          ? `Broj (${activePieceLabel}) — ukupno ≈ ${round0(
                              parsedInputNum * Number(selectedIngredient.piece_grams)
                            )}${selectedIngredient.unit}`
                          : `Količina (${selectedIngredient.unit})`
                      : `Broj porcija (recept ima ukupno ${selectedRecipe?.servings} porc.)`}
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.1"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-700 text-lg font-semibold text-white focus:outline-none focus:border-emerald-500"
                  />
                  <div className="flex gap-2 flex-wrap">
                    {(selectedIngredient && selectedIngredient.unit !== 'porcija' && !activePieceMode
                      ? [50, 100, 150, 200, 250]
                      : activePieceMode
                        ? [0.5, 1, 2, 3, 4]
                        : [0.5, 1, 1.5, 2]
                    ).map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setAmountInput(String(val))}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
                      >
                        {val}{' '}
                        {selectedIngredient
                          ? selectedIngredient.unit === 'porcija'
                            ? 'porc.'
                            : activePieceMode
                              ? activePieceLabel
                              : selectedIngredient.unit
                          : 'porc.'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live macro preview */}
                {previewMacros && (
                  <div className="grid grid-cols-4 gap-2 rounded-2xl bg-slate-950 border border-slate-800 p-3 text-center">
                    <div>
                      <p className="text-[11px] text-slate-400">Kalorije</p>
                      <p className="text-base font-bold text-emerald-400">{round0(previewMacros.kcal)}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Proteini</p>
                      <p className="text-base font-bold text-sky-400">{previewMacros.protein}g</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">UH</p>
                      <p className="text-base font-bold text-amber-400">{previewMacros.carbs}g</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Masti</p>
                      <p className="text-base font-bold text-rose-400">{previewMacros.fat}g</p>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void (selectedIngredient ? handleLogIngredient() : handleLogRecipe())
                  }
                  className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  Dodaj u {MEAL_TYPE_LABELS[mealType].toLowerCase()}
                </button>
              </div>
            ) : loading ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
              </div>
            ) : tab === 'ingredients' ? (
              <div className="space-y-2">
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {['Sve', ...INGREDIENT_CATEGORIES].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-medium whitespace-nowrap shrink-0 transition ${
                        selectedCategory === cat
                          ? 'bg-emerald-500 text-slate-950 font-semibold'
                          : 'bg-slate-950 border border-slate-800 text-slate-400'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setNewIngredientModal({ open: true })}
                  className="w-full py-2.5 px-3 rounded-2xl border border-dashed border-slate-700 hover:border-emerald-500/50 text-emerald-400 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                >
                  <Plus className="w-4 h-4" /> Dodaj novi sastojak ručno
                </button>

                {filteredIngredients.length === 0 ? (
                  <p className="text-center text-xs text-slate-500 py-8">
                    Nema rezultata. Dodaj novi sastojak ili skeniraj barkod!
                  </p>
                ) : (
                  filteredIngredients.map((ing) => (
                    <button
                      key={ing.id}
                      type="button"
                      onClick={() => selectIngredient(ing)}
                      className="w-full text-left p-3 rounded-2xl bg-slate-950/70 hover:bg-slate-800/70 border border-slate-800/80 transition flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-slate-100 truncate">{ing.name}</p>
                        <p className="text-xs text-slate-400 truncate">
                          {ing.brand ? `${ing.brand} · ` : ''}
                          P {ing.protein_per_100g}g · UH {ing.carbs_per_100g}g · M {ing.fat_per_100g}g
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        {ing.unit !== 'porcija' && Number(ing.piece_grams) > 0 ? (
                          <>
                            <p className="text-sm font-bold text-emerald-400">
                              {round0((Number(ing.kcal_per_100g) * Number(ing.piece_grams)) / 100)}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              kcal / 1 {ing.piece_label || 'kom'}
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="text-sm font-bold text-emerald-400">{round0(ing.kcal_per_100g)}</p>
                            <p className="text-[10px] text-slate-500">
                              {ing.unit === 'porcija' ? 'kcal / porcija' : `kcal / 100${ing.unit}`}
                            </p>
                          </>
                        )}
                      </div>
                    </button>
                  ))
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredRecipes.length === 0 ? (
                  <p className="text-center text-xs text-slate-500 py-8">
                    Još nemaš svoje recepte. Napravi ih u kartici <strong>Hrana</strong>!
                  </p>
                ) : (
                  filteredRecipes.map((rec) => {
                    const totals = calcRecipeTotals(rec);
                    const perServing = calcRecipeForServings(rec, 1);
                    return (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => {
                          setSelectedRecipe(rec);
                          setAmountInput('1');
                        }}
                        className="w-full text-left p-3 rounded-2xl bg-slate-950/70 hover:bg-slate-800/70 border border-slate-800/80 transition flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-sm text-slate-100 truncate">{rec.name}</p>
                          <p className="text-xs text-slate-400">
                            {rec.recipe_ingredients.length} sast. · {round0(totals.totalGrams)}g ukupno · P{' '}
                            {perServing.protein}g
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold text-emerald-400">{round0(perServing.kcal)}</p>
                          <p className="text-[10px] text-slate-500">kcal / porcija</p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => void handleBarcodeDetected(code)}
      />

      <IngredientFormModal
        open={newIngredientModal.open}
        onClose={() => setNewIngredientModal({ open: false })}
        prefillBarcode={newIngredientModal.barcode}
        prefillOff={newIngredientModal.off}
        notice={newIngredientModal.notice}
        onSaved={(created) => {
          setIngredients((prev) => [created, ...prev]);
          setNewIngredientModal({ open: false });
          selectIngredient(created);
        }}
      />
    </>
  );
}
