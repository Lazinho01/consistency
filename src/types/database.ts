export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type Gender = 'male' | 'female';
export type IngredientUnit = 'g' | 'ml' | 'porcija';
export type IngredientSource = 'manual' | 'openfoodfacts' | 'seed';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type IntakeTiming = 'before_meal' | 'with_meal' | 'after_meal' | 'anytime';
export type SplitColor = 'emerald' | 'cyan' | 'violet' | 'amber' | 'rose';

export const INGREDIENT_CATEGORIES = [
  'Gotova jela',
  'Voće',
  'Povrće',
  'Meso i riba',
  'Delikates',
  'Mlečno i jaja',
  'Žitarice i pekara',
  'Orašasti i masti',
  'Ostalo',
] as const;

export type IngredientCategory = (typeof INGREDIENT_CATEGORIES)[number];

export interface Profile {
  id: string;
  full_name: string | null;
  daily_calorie_goal: number;
  protein_goal: number;
  carbs_goal: number;
  fat_goal: number;
  water_goal_ml: number;
  daily_step_goal?: number;
  target_weight_kg: number | null;
  height_cm: number | null;
  birth_year: number | null;
  gender: Gender | null;
  activity_level: ActivityLevel;
  share_weight?: boolean;
  share_medications?: boolean;
  timezone?: string;
  checkin_token?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Ingredient {
  id: string;
  created_by: string | null;
  name: string;
  brand: string | null;
  category?: string | null;
  barcode: string | null;
  kcal_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
  unit: IngredientUnit;
  piece_grams?: number | null;
  piece_label?: string | null;
  source: IngredientSource;
  created_at: string;
}

export interface Recipe {
  id: string;
  user_id: string;
  name: string;
  servings: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecipeIngredientRow {
  id: string;
  recipe_id: string;
  ingredient_id: string;
  grams: number;
  ingredient: Ingredient;
}

export interface RecipeWithIngredients extends Recipe {
  recipe_ingredients: RecipeIngredientRow[];
}

export interface FoodLog {
  id: string;
  user_id: string;
  logged_date: string;
  meal_type: MealType;
  ingredient_id: string | null;
  recipe_id: string | null;
  item_name: string;
  amount: number;
  unit: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  created_at: string;
}

export interface WaterLog {
  id: string;
  user_id: string;
  logged_date: string;
  amount_ml: number;
  created_at: string;
}

export interface WeightLog {
  id: string;
  user_id: string;
  logged_date: string;
  weight_kg: number;
  note: string | null;
  created_at: string;
}

export interface GymCheckin {
  id: string;
  user_id: string;
  checked_in_at: string;
  gym_name?: string | null;
  split_id?: string | null;
  source: 'shortcut' | 'manual';
  created_at: string;
}

export interface Medication {
  id: string;
  user_id: string;
  name: string;
  dosage: string | null;
  intake_timing: IntakeTiming;
  times: string[];
  days_of_week: number[]; // 1=Mon..7=Sun
  start_date: string;
  end_date: string | null;
  stock_count: number | null;
  low_stock_threshold: number;
  notes: string | null;
  active: boolean;
  created_at: string;
}

export interface MedicationLog {
  id: string;
  user_id: string;
  medication_id: string;
  logged_date: string;
  scheduled_time: string;
  taken_at: string;
}

export interface StepLog {
  id: string;
  user_id: string;
  logged_date: string;
  steps: number;
  updated_at: string;
}

export interface WorkoutSplit {
  id: string;
  user_id: string;
  name: string;
  color: SplitColor;
  notes: string | null;
  sort_order: number;
  created_at: string;
}

export interface WorkoutExercise {
  id: string;
  user_id: string;
  split_id: string;
  name: string;
  target_sets: number;
  target_reps: string;
  best_weight_kg: number | null;
  best_reps: number | null;
  best_achieved_at: string | null;
  notes: string | null;
  sort_order: number;
  created_at: string;
}

export interface WorkoutSetLog {
  id: string;
  user_id: string;
  exercise_id: string;
  logged_date: string;
  set_number: number;
  weight_kg: number;
  reps: number;
  is_pr: boolean;
  created_at: string;
}

export interface PartnerLink {
  id: string;
  user_a: string;
  user_b: string;
  created_at: string;
}

export interface PartnerInvite {
  id: string;
  code: string;
  created_by: string;
  expires_at: string;
  created_at: string;
}

export interface MacroTotals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface OpenFoodFactsProduct {
  barcode: string;
  name: string;
  brand: string | null;
  kcal_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
  unit: IngredientUnit;
}
