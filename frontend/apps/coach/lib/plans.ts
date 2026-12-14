// The predefined 1-hour hockey plans. They have always lived in the frontend
// (there is no plans table); exercises are matched by name against the hockey
// set in the library, so names must stay identical to internal/coach/hockey.go.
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
      ex('Skater Jumps', 3, 8),
      ex('Medicine Ball Rotational Throws', 3, 6, 5),
      ex('Bulgarian Split Squats', 2, 8, 15),
      ex('Pallof Press', 3, 10),
      ex('Goblet Squats', 2, 8, 20),
      ex('Plank met Shoulder Taps', 2, 12),
    ],
  },
  {
    id: 'plan-2',
    category: 'lower',
    minutes: 50,
    intensity: 'veryHigh',
    exercises: [
      ex('Bulgarian Split Squats', 4, 6, 20),
      ex('Skater Jumps', 4, 10),
      ex('Single-Leg Romanian Deadlift (RDL)', 3, 8, 25),
      ex('Cossack Squats', 3, 8, 10),
      ex('Glute Bridges', 3, 15),
    ],
  },
  {
    id: 'plan-3',
    category: 'core',
    minutes: 30,
    intensity: 'medium',
    exercises: [
      ex('Pallof Press', 3, 12),
      ex('Russian Twists', 3, 20, 10),
      ex('Plank met Shoulder Taps', 3, 20),
      ex('Medicine Ball Rotational Throws', 3, 10, 5),
    ],
  },
  {
    id: 'plan-4',
    category: 'upper',
    minutes: 40,
    intensity: 'medium',
    exercises: [
      ex('Pull-ups', 4, 8),
      ex('Dumbbell Rows', 3, 10, 20),
      ex('Push-ups', 3, 15),
      ex('Pallof Press', 3, 10),
      ex('Russian Twists', 3, 20, 10),
    ],
  },
  {
    id: 'plan-5',
    category: 'full',
    minutes: 60,
    intensity: 'high',
    exercises: [
      ex('Goblet Squats', 4, 10, 25),
      ex('Pull-ups', 4, 8),
      ex('Medicine Ball Rotational Throws', 3, 10, 8),
      ex('Bulgarian Split Squats', 3, 10, 15),
      ex('Single-Leg Romanian Deadlift (RDL)', 3, 10, 20),
      ex('Plank met Shoulder Taps', 3, 16),
      ex('Glute Bridges', 3, 15),
      ex('Cossack Squats', 3, 8, 10),
    ],
  },
  {
    id: 'plan-6',
    category: 'full',
    minutes: 60,
    intensity: 'veryHigh',
    exercises: [
      ex('Burpees', 4, 15),
      ex('Jump Squats', 4, 12),
      ex('Overhead Press', 4, 10, 15),
      ex('Lunges', 3, 12, 10),
      ex('Pull-ups', 3, 8),
      ex('Push-ups', 3, 20),
      ex('Deadbugs', 3, 16),
      ex('Plank', 3, 60),
    ],
  },
  {
    id: 'plan-7',
    category: 'upper',
    minutes: 60,
    intensity: 'high',
    exercises: [
      ex('Pull-ups', 4, 10),
      ex('Overhead Press', 4, 10, 20),
      ex('Dumbbell Rows', 4, 10, 25),
      ex('Push-ups', 4, 20),
      ex('Bicep Curls', 3, 12, 15),
      ex('Tricep Dips', 3, 15),
    ],
  },
  {
    id: 'plan-8',
    category: 'lower',
    minutes: 60,
    intensity: 'veryHigh',
    exercises: [
      ex('Goblet Squats', 4, 15, 20),
      ex('Lunges', 4, 20, 10),
      ex('Bulgarian Split Squats', 3, 12, 15),
      ex('Single-Leg Romanian Deadlift (RDL)', 3, 12, 20),
      ex('Calf Raises', 4, 20, 15),
      ex('Glute Bridges', 3, 20),
      ex('Leg Raises', 3, 15),
    ],
  },
  {
    id: 'plan-9',
    category: 'full',
    minutes: 60,
    intensity: 'high',
    exercises: [
      ex('Barbell Deadlift', 4, 6, 60),
      ex('Dumbbell Bench Press', 4, 8, 22),
      ex('Barbell Bent Over Row', 3, 10, 40),
      ex('Barbell Back Squat', 3, 8, 50),
      ex('Overhead Press', 3, 10, 35),
      ex('Deadbugs', 3, 12),
    ],
  },
  {
    id: 'plan-10',
    category: 'full',
    minutes: 45,
    intensity: 'high',
    exercises: [
      ex('Kettlebell Swings', 4, 15, 16),
      ex('Dumbbell Rows', 3, 10, 18),
      ex('Kettlebell Clean & Press', 3, 8, 12),
      ex('Bulgarian Split Squats', 3, 10, 14),
      ex('Push-ups', 3, 15),
      ex('Russian Twists', 3, 20, 10),
    ],
  },
]

/** Rest between sets for plans, which never stored one. */
export const PLAN_REST = '90s'
