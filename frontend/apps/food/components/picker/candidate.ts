import { asKind } from '../../lib/calc'
import type { FoodKind, Product, ProductSource } from '../../lib/types'

export type MacroField = 'calories' | 'protein' | 'carbs' | 'fat' | 'fiber'
export const MACRO_FIELDS: MacroField[] = ['calories', 'protein', 'carbs', 'fat', 'fiber']

/**
 * A candidate waiting for review. `basis` says what the numbers describe:
 * per100 = per 100 g/ml (search, barcode, label photo); total = one whole
 * portion (plate photo, your history, manual entry of a known portion).
 */
export interface Candidate {
  barcode?: string
  name: string
  brand?: string
  image?: string
  source?: ProductSource
  type: FoodKind
  basis: 'per100' | 'total'
  /** per100: the usual portion, used as the starting amount. total: grams in one portion. */
  servingGrams?: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  /** Values a label photo couldn't read; Review asks for them. */
  missing?: MacroField[]
  /** Optional hint shown under the values, e.g. "Estimated from your photo". */
  note?: string
}

const SOURCES: ProductSource[] = ['history', 'nevo', 'off', 'user']

export function asSource(v: unknown): ProductSource | undefined {
  return SOURCES.includes(v as ProductSource) ? (v as ProductSource) : undefined
}

// The model may name fields a little differently than we do.
const FIELD_ALIASES: Record<string, MacroField> = {
  calories: 'calories',
  kcal: 'calories',
  energy: 'calories',
  protein: 'protein',
  proteins: 'protein',
  carbs: 'carbs',
  carbohydrates: 'carbs',
  fat: 'fat',
  fats: 'fat',
  fiber: 'fiber',
  fibre: 'fiber',
}

/** Known macro fields from a label response's `missing`, in display order. */
export function missingFields(raw: unknown): MacroField[] {
  if (!Array.isArray(raw)) return []
  const got = new Set(raw.map((x) => FIELD_ALIASES[String(x).toLowerCase().trim()]).filter(Boolean))
  return MACRO_FIELDS.filter((f) => got.has(f))
}

const positive = (n: unknown) => (typeof n === 'number' && n > 0 ? n : undefined)

/** A search/barcode/photo result as a review candidate. Tolerates older responses without basis or source. */
export function fromProduct(p: Product, barcode?: string): Candidate {
  const serving = p.basis === 'serving'
  return {
    barcode: p.barcode?.trim() || barcode,
    name: p.name?.trim() || '',
    brand: p.brand?.trim() || undefined,
    image: p.image || undefined,
    source: asSource(p.source),
    type: asKind(p.type),
    basis: serving ? 'total' : 'per100',
    servingGrams: positive(p.serving_grams),
    calories: Number(p.calories) || 0,
    protein: Number(p.protein) || 0,
    carbs: Number(p.carbs) || 0,
    fat: Number(p.fat) || 0,
    fiber: Number(p.fiber) || 0,
    missing: missingFields(p.missing),
  }
}
