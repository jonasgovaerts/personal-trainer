// Mifflin-St Jeor BMR -> TDEE -> goals. ±500 kcal when cutting/bulking towards the
// target weight; protein 2.2 g and fat 1 g per kg target weight, carbs fill the rest.

export interface BodyInput {
  gender: string
  birth_date: string
  height: number
  current_weight: number
  target_weight: number
  activity_level: string
}

export interface Goals {
  goal_calories: number
  goal_protein: number
  goal_carbs: number
  goal_fat: number
}

export const ACTIVITY_LEVELS = ['1.2', '1.375', '1.55', '1.725', '1.9'] as const
export const POSITIONS = ['Aanvaller', 'Verdediger', 'Doelman'] as const

export function ageFrom(birthDate: string): number {
  if (!birthDate) return 30
  const b = new Date(birthDate)
  if (Number.isNaN(b.getTime())) return 30
  const now = new Date()
  let age = now.getFullYear() - b.getFullYear()
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) age--
  return age
}

export function phase(current: number, target: number): 'cut' | 'maintain' | 'bulk' {
  if (target < current) return 'cut'
  if (target > current) return 'bulk'
  return 'maintain'
}

export function calculateGoals(b: BodyInput): Goals & { bmr: number; tdee: number } {
  const weight = b.current_weight || 80
  const target = b.target_weight || weight
  const height = b.height || 180
  const age = ageFrom(b.birth_date)
  const activity = parseFloat(b.activity_level) || 1.375

  const bmr = 10 * weight + 6.25 * height - 5 * age + (b.gender === 'female' ? -161 : 5)
  const tdee = bmr * activity
  const p = phase(weight, target)
  const calories = Math.round(tdee + (p === 'cut' ? -500 : p === 'bulk' ? 500 : 0))
  const protein = Math.round(target * 2.2)
  const fat = Math.round(target * 1.0)
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4))
  return {
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    goal_calories: calories,
    goal_protein: protein,
    goal_carbs: carbs,
    goal_fat: fat,
  }
}

export function profileComplete(p: { name: string; gender: string; current_weight: number }): boolean {
  return !!(p.name && p.gender && p.current_weight > 0)
}
