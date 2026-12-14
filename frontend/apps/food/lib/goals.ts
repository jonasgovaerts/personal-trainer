import { useSession } from '@shared/session'

export interface Goals {
  calories: number
  protein: number
  carbs: number
  fat: number
  water: number
}

/** Daily goals from the core profile, with the old app's defaults when unset. */
export function useGoals(): Goals {
  const { profile } = useSession()
  return {
    calories: profile.goal_calories || 2500,
    protein: profile.goal_protein || 150,
    carbs: profile.goal_carbs || 250,
    fat: profile.goal_fat || 80,
    water: profile.goal_water_ml || 2500,
  }
}
