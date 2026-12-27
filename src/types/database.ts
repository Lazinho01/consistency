export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type Gender = 'male' | 'female';
export type IngredientUnit = 'g' | 'ml';
export type IngredientSource = 'manual' | 'openfoodfacts' | 'seed';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export const INGREDIENT_CATEGORIES = [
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
  target_weight_kg: number | null;
  height_cm: number | null;
  birth_year: number | null;
  gender: Gender | null;
  activity_level: ActivityLevel;
  share_weight?: boolean;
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
  source: 'shortcut' | 'manual';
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
