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

export type PlanSport = 'running' | 'cycling' | 'multisport' | 'strength' | 'mobility' | 'hockey' | 'choice' | 'rest'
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
  run?: RunSpec
}

/** A session in a generated (not yet saved) event plan. */
export interface PlanSessionDraft {
  date: string
  sport: PlanSport
  title: string
  duration_min: number
  distance_km: number
  intensity: PlanIntensity
  notes: string
  run?: RunSpec
}

/** A run step by step (internal/coach/runspec.go); the iPhone app sends it to the watch. */
export interface RunSpec {
  kind: 'easy' | 'long' | 'tempo' | 'intervals'
  kilometers: number
  tempo_minutes: number
  reps: number
  rep_meters: number
  rep_seconds?: number
  rep_pace?: 'interval' | 'tempo'
  /** On a treadmill. */
  indoor?: boolean
  recovery_seconds: number
  warmup_minutes: number
  cooldown_minutes: number
}

/** multisport = a run + bike event such as a duathlon. */
export type EventSport = 'running' | 'cycling' | 'multisport' | 'hockey'

/** What the user tells the AI about an event (internal/coach/eventplan.go eventInput). */
export interface EventInput {
  name: string
  date: string
  sport: EventSport
  distance_km: number
  goal: string
  current_volume: string
  sessions_per_week: number
  available_days: string[]
  language: string
}

/** A generated plan before it is saved. */
export interface PlanPreview {
  event: EventInput
  start_date: string
  weeks: { week: number; monday: string; focus: string; sessions: PlanSessionDraft[] }[]
  warnings: string[]
}

/** A saved event with plan progress. */
export interface TrainingEvent {
  id: number
  name: string
  /** YYYY-MM-DD (or a full timestamp from the API). */
  date: string
  sport: EventSport
  distance_km: number
  goal: string
  sessions_total: number
  sessions_done: number
  days_to_go: number
}

/** An Apple Health workout (internal/coach/activities.go activityOut). */
export interface Activity {
  id: number
  name: string
  kind: 'running' | 'cycling' | 'swimming' | 'walking' | 'strength' | 'hockey' | 'other'
  start: string
  duration_sec: number
  distance_km: number
  kcal: number
  avg_hr: number
  max_hr: number
  pace_sec_km?: number
  speed_kmh?: number
}

export interface SportSummary {
  sessions_8w: number
  per_week_8w: number
  km_per_week_8w: number
  km_per_week_4w: number
  longest_8w_km: number
  longest_26w_km: number
  peak_week_km_26w: number
  typical_pace_sec_km?: number
  typical_speed_kmh?: number
  last_date?: string
  sessions_26w: number
}

/** Recorded training and estimated running pace zones (seconds per km). */
export interface TrainingSummary {
  running: SportSummary
  cycling: SportSummary
  other_sessions_8w: number
  pace_zones: { name: 'easy' | 'steady' | 'tempo' | 'interval'; fast: number; slow: number }[]
  zones_from?: string
}
