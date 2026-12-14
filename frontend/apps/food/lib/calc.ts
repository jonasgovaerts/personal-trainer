import { localDate, parseDate } from '@shared/format'
import { MEALS, type FoodKind, type Macros, type MealName } from './types'

export const ZERO: Macros = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }

/** The old app tracked fibre against a fixed 25 g; the profile has no fibre goal. */
export const FIBER_GOAL = 25

export function sum(items: Macros[]): Macros {
  return items.reduce<Macros>(
    (acc, i) => ({
      calories: acc.calories + (i.calories || 0),
      protein: acc.protein + (i.protein || 0),
      carbs: acc.carbs + (i.carbs || 0),
      fat: acc.fat + (i.fat || 0),
      fiber: acc.fiber + (i.fiber || 0),
    }),
    { ...ZERO },
  )
}

/** Round to one decimal, the precision the log stores and shows. */
export const r1 = (n: number) => Math.round(n * 10) / 10

export function scale<T extends Macros>(m: T, factor: number): T {
  return {
    ...m,
    calories: Math.round(m.calories * factor),
    protein: r1(m.protein * factor),
    carbs: r1(m.carbs * factor),
    fat: r1(m.fat * factor),
    fiber: r1(m.fiber * factor),
  }
}

/** Same windows the backend uses when no meal is sent. */
export function mealForTime(d = new Date()): MealName {
  const h = d.getHours()
  if (h >= 5 && h < 11) return 'breakfast'
  if (h >= 11 && h < 16) return 'lunch'
  if (h >= 16 && h < 18) return 'snack'
  if (h >= 18 && h < 22) return 'dinner'
  return 'snack'
}

export function asMeal(v: unknown): MealName {
  return MEALS.includes(v as MealName) ? (v as MealName) : 'snack'
}

export function asKind(v: unknown): FoodKind {
  return v === 'drink' ? 'drink' : 'food'
}

/** Timestamp for an entry logged on `day`: that date at the current clock time. */
export function stampFor(day: string): string {
  const now = new Date()
  const d = parseDate(day)
  d.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds())
  return d.toISOString()
}

/** Calendar day (local) an entry belongs to. */
export function dayOf(timestamp: string): string {
  return localDate(new Date(timestamp))
}

export function addDays(day: string, n: number): string {
  const d = parseDate(day)
  d.setDate(d.getDate() + n)
  return localDate(d)
}

export function unitOf(kind: FoodKind): 'g' | 'ml' {
  return kind === 'drink' ? 'ml' : 'g'
}

/** Parse a number field; empty or junk becomes 0. Accepts a decimal comma. */
export function num(v: string): number {
  const n = parseFloat(v.replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}
