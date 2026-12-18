// The predefined 1-hour running and cycling plans. They have always lived in the
// frontend (there is no plans table); exercises are matched by name against the
// sport set in the library, so names must stay identical to internal/coach/sport.go.
// Names and descriptions are translated in i18n.ts (plan.<id>.name / .desc).

export type PlanCategory = 'full' | 'lower' | 'upper' | 'core'
export type Intensity = 'medium' | 'high' | 'veryHigh'

export interface PlanExercise {
  name: string
  sets: number
  reps: number
  weight: number
}

export interface Plan {
  id: string
  category: PlanCategory
  minutes: number
  intensity: Intensity
  exercises: PlanExercise[]
}

const ex = (name: string, sets: number, reps: number, weight = 0): PlanExercise => ({ name, sets, reps, weight })

export const PLANS: Plan[] = [
  {
    id: 'plan-1',
    category: 'full',
    minutes: 45,
    intensity: 'high',
    exercises: [
      ex('Bulgarian Split Squat', 3, 8),
      ex('Pallof Press', 3, 10),
      ex('Glute Bridge / Hip Thrust', 3, 12),
      ex('Dead Bug', 3, 12),
      ex('Step-Ups', 3, 10),
      ex('Lateral Band Walks', 3, 15),
    ],
  },
  {
    id: 'plan-2',
    category: 'lower',
    minutes: 50,
    intensity: 'veryHigh',
    exercises: [
      ex('Bulgarian Split Squat', 4, 8),
      ex('Glute Bridge / Hip Thrust', 4, 15),
      ex('Calf Raises', 4, 20),
      ex('Step-Ups', 3, 12),
      ex('Single-Leg Romanian Deadlift', 3, 10),
    ],
  },
  {
    id: 'plan-3',
    category: 'core',
    minutes: 30,
    intensity: 'medium',
    exercises: [
      ex('Pallof Press', 3, 12),
      ex('Dead Bug', 3, 16),
      ex('Side Plank', 3, 30),
      ex('Copenhagen Plank', 3, 20),
    ],
  },
  {
    id: 'plan-4',
    category: 'upper',
    minutes: 40,
    intensity: 'medium',
    exercises: [
      ex('Pallof Press', 4, 12),
      ex('Dead Bug', 3, 12),
      ex('Clamshells met band', 3, 15),
      ex('Hip Flexor Stretch (Lunge Stretch)', 3, 30),
    ],
  },
  {
    id: 'plan-5',
    category: 'full',
    minutes: 60,
    intensity: 'high',
    exercises: [
      ex('Bulgarian Split Squat', 3, 10),
      ex('Glute Bridge / Hip Thrust', 3, 15),
      ex('Calf Raises', 3, 20),
      ex('Pallof Press', 3, 12),
      ex('Dead Bug', 3, 16),
      ex('Step-Ups', 3, 12),
      ex('Lateral Band Walks', 3, 15),
      ex('Single-Leg Romanian Deadlift', 3, 10),
    ],
  },
  {
    id: 'plan-6',
    category: 'full',
    minutes: 60,
    intensity: 'veryHigh',
    exercises: [
      ex('Bulgarian Split Squat', 4, 10),
      ex('Glute Bridge / Hip Thrust', 4, 20),
      ex('Calf Raises', 4, 25),
      ex('Single-Leg Romanian Deadlift', 4, 12),
      ex('Dead Bug', 4, 20),
      ex('Pallof Press', 3, 15),
      ex('Side Plank', 3, 30),
      ex('Copenhagen Plank', 3, 20),
    ],
  },
  {
    id: 'plan-7',
    category: 'upper',
    minutes: 45,
    intensity: 'high',
    exercises: [
      ex('Pallof Press', 4, 15),
      ex('Dead Bug', 3, 16),
      ex('Clamshells met band', 4, 15),
      ex('Hip Flexor Stretch (Lunge Stretch)', 3, 30),
    ],
  },
  {
    id: 'plan-8',
    category: 'lower',
    minutes: 60,
    intensity: 'veryHigh',
    exercises: [
      ex('Bulgarian Split Squat', 4, 10),
      ex('Single-Leg Romanian Deadlift', 4, 12),
      ex('Glute Bridge / Hip Thrust', 4, 20),
      ex('Step-Ups', 4, 12),
      ex('Calf Raises', 4, 25),
      ex('Lateral Band Walks', 3, 20),
      ex('Side Plank', 3, 30),
    ],
  },
  {
    id: 'plan-9',
    category: 'core',
    minutes: 35,
    intensity: 'medium',
    exercises: [
      ex('Pallof Press', 4, 15),
      ex('Dead Bug', 4, 20),
      ex('Side Plank', 4, 40),
      ex('Copenhagen Plank', 4, 25),
    ],
  },
  {
    id: 'plan-10',
    category: 'full',
    minutes: 45,
    intensity: 'high',
    exercises: [
      ex('Glute Bridge / Hip Thrust', 3, 15),
      ex('Calf Raises', 3, 20),
      ex('Bulgarian Split Squat', 3, 10),
      ex('Step-Ups', 3, 12),
      ex('Lateral Band Walks', 3, 15),
      ex('Dead Bug', 3, 16),
      ex('Pallof Press', 3, 12),
      ex('Single-Leg Romanian Deadlift', 3, 10),
    ],
  },
]

/** Rest between sets for plans, which never stored one. */
export const PLAN_REST = '90s'
