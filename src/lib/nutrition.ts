import type {
  ActivityLevel,
  Gender,
  Ingredient,
  MacroTotals,
  MealType,
  RecipeWithIngredients,
} from '../types/database';

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  breakfast: 'Doručak',
  lunch: 'Ručak',
  dinner: 'Večera',
  snack: 'Užina',
};

export const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function round0(val: number): number {
  return Math.round(val);
}

export function calcMacrosForAmount(
  ingredient: Pick<
    Ingredient,
    'kcal_per_100g' | 'protein_per_100g' | 'carbs_per_100g' | 'fat_per_100g'
  > & { unit?: Ingredient['unit'] },
  amount: number
): MacroTotals {
  const factor = ingredient.unit === 'porcija' ? amount : amount / 100;
  return {
    kcal: round1(Number(ingredient.kcal_per_100g) * factor),
    protein: round1(Number(ingredient.protein_per_100g) * factor),
    carbs: round1(Number(ingredient.carbs_per_100g) * factor),
    fat: round1(Number(ingredient.fat_per_100g) * factor),
  };
}

export function calcRecipeTotals(recipe: RecipeWithIngredients): MacroTotals & { totalGrams: number } {
  return recipe.recipe_ingredients.reduce(
    (acc, row) => {
      if (!row.ingredient) return acc;
      const m = calcMacrosForAmount(row.ingredient, Number(row.grams));
      return {
        kcal: round1(acc.kcal + m.kcal),
        protein: round1(acc.protein + m.protein),
        carbs: round1(acc.carbs + m.carbs),
        fat: round1(acc.fat + m.fat),
        totalGrams: round1(acc.totalGrams + Number(row.grams)),
      };
    },
    { kcal: 0, protein: 0, carbs: 0, fat: 0, totalGrams: 0 }
  );
}

export function calcRecipeForServings(recipe: RecipeWithIngredients, servingsToLog: number): MacroTotals {
  const totals = calcRecipeTotals(recipe);
  const ratio = servingsToLog / Math.max(Number(recipe.servings) || 1, 0.01);
  return {
    kcal: round1(totals.kcal * ratio),
    protein: round1(totals.protein * ratio),
    carbs: round1(totals.carbs * ratio),
    fat: round1(totals.fat * ratio),
  };
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDateISO(dateISO: string, deltaDays: number): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function formatDisplayDate(dateISO: string): string {
  const today = getTodayISO();
  if (dateISO === today) return 'Danas';
  if (dateISO === shiftDateISO(today, -1)) return 'Juče';
  if (dateISO === shiftDateISO(today, 1)) return 'Sutra';

  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('sr-Latn-RS', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export interface TdeeResult {
  bmr: number;
  tdee: number;
  targetCalories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export function calculateTDEE(params: {
  gender: Gender;
  age: number;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goalDeltaKcal: number; // e.g., -400 cut, 0 maintain, +300 bulk
}): TdeeResult {
  const { gender, age, heightCm, weightKg, activityLevel, goalDeltaKcal } = params;
  // Mifflin-St Jeor equation
  const bmr =
    gender === 'male'
      ? 10 * weightKg + 6.25 * heightCm - 5 * age + 5
      : 10 * weightKg + 6.25 * heightCm - 5 * age - 161;

  const tdee = Math.round(bmr * ACTIVITY_MULTIPLIERS[activityLevel]);
  const targetCalories = Math.max(1200, tdee + goalDeltaKcal);

  // Balanced fitness macro split: ~2g protein/kg, ~25% fat, remainder carbs
  const protein = Math.round(weightKg * 1.9);
  const fat = Math.round((targetCalories * 0.25) / 9);
  const remainingKcal = Math.max(0, targetCalories - protein * 4 - fat * 9);
  const carbs = Math.round(remainingKcal / 4);

  return {
    bmr: Math.round(bmr),
    tdee,
    targetCalories,
    protein,
    carbs,
    fat,
  };
}
