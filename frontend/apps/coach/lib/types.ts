// Shapes returned by the coach service (internal/coach/models.go).

export type Source = 'sport' | 'library' | 'custom'

export interface Equipment {
  id: number
  key: string
  name: string
}

export interface Exercise {
  id: number
  user_id?: number
  source: Source
  external_id?: string
  name: string
  description: string
  sport_benefit: string
  body_part: string
  target: string
  secondary_muscles: string[] | null
  /** Only present on GET /api/exercises/{id}. */
  steps?: string[] | null
  video_url: string
  image_url: string
  equipment?: Equipment[]
}

export interface RoutineExercise {
  id?: number
  routine_id?: number
  exercise_id: number
  exercise?: Exercise
  position: number
  sets: number
  reps: string
  rest: string
}

export interface Routine {
  id: number
  user_id: number
  name: string
  exercises: RoutineExercise[]
  created_at: string
}

export interface WorkoutLog {
  id: number
  workout_id: number
  exercise_id: number
  exercise?: Exercise
  sets: number
  reps: number
  weight_kg: number
  completed: boolean
}

export interface Workout {
  id: number
  user_id: number
  date: string
  notes: string
  calories_burned: number
  logs: WorkoutLog[] | null
}

export type PlanSport = 'running' | 'cycling' | 'strength' | 'mobility' | 'rest'
export type PlanIntensity = '' | 'easy' | 'moderate' | 'hard' | 'race'

export interface PlannedSession {
  id: number
  user_id: number
  /** YYYY-MM-DD. */
  date: string
  sport: PlanSport
  title: string
  duration_min: number
  distance_km: number
  intensity: string
  notes: string
  routine_id: number | null
  completed: boolean
}
