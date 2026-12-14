// Shapes of the food service's JSON (internal/food/models.go), plus the
// cross-service bits food reads for burned calories.

export type MealName = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export type FoodKind = 'food' | 'drink'

export const MEALS: MealName[] = ['breakfast', 'lunch', 'dinner', 'snack']

export interface Macros {
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

/** A logged food or drink (NutritionLog). */
export interface Entry extends Macros {
  id: number
  barcode?: string
  name: string
  portion_grams: number
  type: FoodKind
  meal: MealName
  timestamp: string
}

/** Body for POST/PUT /api/nutrition. */
export interface EntryInput extends Macros {
  barcode?: string
  name: string
  portion_grams?: number
  type: FoodKind
  meal: MealName
  timestamp: string
}

/** Open Food Facts / local cache result; values per 100 g or ml. */
export interface Product {
  name?: string | null
  brand?: string | null
  calories?: number
  protein?: number
  carbs?: number
  fat?: number
  fiber?: number
  image?: string | null
  type?: string
  source?: string
}

export interface MealItem extends Macros {
  id?: number
  meal_id?: number
  barcode?: string
  name: string
  portion_grams: number
  type: FoodKind
}

export interface SavedMeal {
  id: number
  name: string
  servings: number
  items: MealItem[]
  created_at: string
}

export interface WaterEntry {
  id: number
  ml: number
  timestamp: string
}

/** Something picked in the food picker, already scaled to what was eaten. */
export interface PickedItem extends Macros {
  barcode?: string
  name: string
  portion_grams: number
  type: FoodKind
}

/** Coach: GET /api/workouts/history (only the fields food uses). */
export interface Workout {
  id: number
  date: string
  notes: string
  calories_burned: number
  logs?: unknown[]
}

/** Core: GET /api/health/activities (only the fields food uses). */
export interface Activity {
  id: number
  name: string
  start: string
  duration_sec: number
  active_energy_kcal: number
}
