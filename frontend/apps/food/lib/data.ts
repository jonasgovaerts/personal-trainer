// Food service calls. Everything is scoped to the session user server-side, so
// there is no user id anywhere in these URLs.
import i18n from 'i18next'
import { api, ApiError } from '@shared/api'
import { asKind, asMeal } from './calc'
import type { Entry, EntryInput, MealItem, Product, SavedMeal, WaterEntry } from './types'

function list<T>(v: T[] | null | undefined): T[] {
  return Array.isArray(v) ? v : []
}

function toEntry(raw: Entry): Entry {
  return {
    ...raw,
    calories: raw.calories || 0,
    protein: raw.protein || 0,
    carbs: raw.carbs || 0,
    fat: raw.fat || 0,
    fiber: raw.fiber || 0,
    portion_grams: raw.portion_grams || 0,
    type: asKind(raw.type),
    meal: asMeal(raw.meal),
  }
}

const entries = (v: Entry[] | null) => list(v).map(toEntry)

/** Typed bodies are plain JSON objects; the api client wants a record. */
const json = (body: object) => body as Record<string, unknown>

/** Language for food names from the food databases. */
const lang = () => (i18n.language?.startsWith('nl') ? 'nl' : 'en')

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024

export const food = {
  day: (date: string) => api.food.get<Entry[] | null>(`/api/nutrition?date=${date}`).then(entries),
  range: (start: string, end: string) =>
    api.food.get<Entry[] | null>(`/api/nutrition?start_date=${start}&end_date=${end}`).then(entries),
  create: (body: EntryInput) => api.food.post<Entry>('/api/nutrition', json(body)).then(toEntry),
  update: (id: number, body: EntryInput) => api.food.put<Entry>(`/api/nutrition/${id}`, json(body)).then(toEntry),
  remove: (id: number) => api.food.del<unknown>(`/api/nutrition/${id}`),

  /** Ranked: your history, NEVO, then Open Food Facts; names in the UI language. */
  search: (q: string) =>
    api.food.get<Product[] | null>(`/api/nutrition/search?q=${encodeURIComponent(q)}&lang=${lang()}`).then(list),
  barcode: (code: string) =>
    api.food.get<Product>(`/api/nutrition/barcode?barcode=${encodeURIComponent(code)}&lang=${lang()}`),
  /**
   * `label` reads a nutrition table exactly (per 100 g/ml, with `missing`);
   * `plate` estimates a whole meal. Multipart field is `image`; optional
   * `prompt` adds context for the model.
   */
  analyze: (image: Blob, mode: 'plate' | 'label', prompt: string) => {
    const form = new FormData()
    form.append('image', image, image instanceof File ? image.name : 'capture.jpg')
    if (prompt.trim()) form.append('prompt', prompt.trim())
    return api.food.post<Product>(`/api/nutrition/analyze?mode=${mode}`, form)
  },

  meals: () => api.food.get<SavedMeal[] | null>('/api/meals').then(list),
  saveMeal: (id: number | null, body: { name: string; servings: number; items: MealItem[] }) =>
    id ? api.food.put<SavedMeal>(`/api/meals/${id}`, body) : api.food.post<SavedMeal>('/api/meals', body),
  deleteMeal: (id: number) => api.food.del<unknown>(`/api/meals/${id}`),

  water: (date: string) => api.food.get<WaterEntry[] | null>(`/api/water?date=${date}`).then(list),
  addWater: (ml: number, timestamp: string) => api.food.post<WaterEntry>('/api/water', { ml, timestamp }),
  removeWater: (id: number) => api.food.del<unknown>(`/api/water/${id}`),
}

// Server messages food's handlers send for errors the user can act on, mapped
// to translated text so Dutch users don't get English.
const SERVER_MESSAGES: Record<string, string> = {
  'Invalid barcode': 'food.err.badBarcode',
  'Product not found': 'food.err.notFound',
  'Could not reach the food database': 'food.err.foodDb',
  'Could not read a nutrition label in the photo': 'food.err.noLabel',
  'File too large or invalid form': 'food.err.photoTooBig',
  'File must be an image': 'food.err.photoType',
  'Image is required': 'food.err.photoType',
  'Photo analysis is not configured': 'food.err.aiOff',
  'Photo analysis is unavailable right now': 'food.err.aiDown',
  'Could not analyze the photo, try again': 'food.err.aiFailed',
  'Meal name is required': 'food.meals.needName',
  'A meal needs at least one item': 'food.meals.needItems',
}

/**
 * User-facing text for a failed call: a translated version of the server's
 * message when it is one the user can act on, otherwise the translated
 * fallback. Details only go to the console. Returns null for a 401 (the page is
 * already on its way to sign-in).
 */
export function failText(err: unknown, fallback: string, context: string): string | null {
  console.error(`food: ${context} failed`, err)
  if (err instanceof ApiError) {
    if (err.status === 401) return null
    const key = SERVER_MESSAGES[err.message]
    if (key) return i18n.t(key)
  }
  return fallback
}
