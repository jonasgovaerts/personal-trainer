export interface Measurement {
  id: number
  weight_kg: number
  chest: number
  waist: number
  hips: number
  bicep: number
  thigh: number
  calf: number
  neck: number
  timestamp: string
}

export const MEASUREMENT_FIELDS = ['weight_kg', 'waist', 'chest', 'hips', 'thigh', 'calf', 'bicep', 'neck'] as const
export type MeasurementField = (typeof MEASUREMENT_FIELDS)[number]

export interface Photo {
  id: number
  url: string
  note: string
  taken_at: string
}

export interface HealthActivity {
  id: number
  name: string
  start: string
  end: string
  duration_sec: number
  active_energy_kcal: number
  distance_km: number
  avg_heart_rate: number
  max_heart_rate: number
  step_count: number
}

export interface HealthMetric {
  id: number
  name: string
  date: string
  min: number
  max: number
  avg: number
  qty: number
  units: string
}

/** GET food /api/summary/today */
export interface FoodSummary {
  date: string
  calories: number
  protein: number
  carbs: number
  fat: number
  items: { meal: string; name: string; calories: number }[]
}

/** GET coach /api/summary/today */
export interface CoachSummary {
  date: string
  calories_burned: number
  workouts: string[]
}

/** GET coach /api/workouts/history (subset used by Progress) */
export interface Workout {
  id: number
  date: string
  notes: string
  calories_burned: number
  logs: {
    id: number
    sets: number
    reps: number
    weight_kg: number
    exercise?: { id: number; name: string }
  }[]
}
