import type { Exercise, Source } from './types'

// An in-progress workout. It lives in localStorage until it is saved or
// discarded, so a reload, a phone lock or a tab switch never loses sets.

export type Mode = 'standard' | 'circuit'

export interface SessionExercise {
  id: number
  name: string
  source: Source
  body_part: string
  target: string
  description: string
  hockey_benefit: string
  video_url: string
  /** Older stored sessions predate this field. */
  image_url?: string
}

export interface SetEntry {
  reps: number
  weight: number
  done: boolean
}

export interface SessionItem {
  exercise: SessionExercise
  /** Rest after each set, in seconds. */
  rest: number
  sets: SetEntry[]
}

export interface Cursor {
  ex: number
  set: number
}

export interface SessionState {
  /** Unique per started session; lets /session tell a reload from a new start. */
  key: string
  name: string
  items: SessionItem[]
  mode: Mode
  cursor: Cursor
  startedAt: number
  restUntil: number | null
  /** Set once the workout row exists, so a retried save doesn't create a second one. */
  workoutId?: number
  /** How many logged sets have been sent to the server. */
  synced?: number
}

export interface SessionEntry {
  exercise: Exercise
  sets: number
  reps: number
  weight: number
  rest: string
}

const STORAGE_KEY = 'coach.session'
export const REST_DEFAULT = 90

/** "90s", "90", "1m", "1:30", "2 min" -> seconds. */
export function parseRest(r?: string | null): number {
  if (!r) return REST_DEFAULT
  const clock = r.match(/^\s*(\d+):(\d{1,2})\s*$/)
  if (clock) return Number(clock[1]) * 60 + Number(clock[2])
  const both = r.match(/(\d+)\s*m(?:in)?\D*?(\d+)\s*s/i)
  if (both) return Number(both[1]) * 60 + Number(both[2])
  const m = r.match(/(\d+(?:[.,]\d+)?)/)
  if (!m) return REST_DEFAULT
  let s = parseFloat(m[1].replace(',', '.'))
  if (/m/i.test(r) && !/s/i.test(r.replace(/min/i, ''))) s *= 60
  return Math.round(s) || REST_DEFAULT
}

/** "8-10" -> 8, "12" -> 12, "AMRAP" -> 0. */
export function parseReps(r?: string | number | null): number {
  if (typeof r === 'number') return r
  const m = (r ?? '').match(/\d+/)
  return m ? parseInt(m[0], 10) : 0
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

function slim(e: Exercise): SessionExercise {
  return {
    id: e.id,
    name: e.name,
    source: e.source,
    body_part: e.body_part,
    target: e.target,
    description: e.description,
    hockey_benefit: e.hockey_benefit,
    video_url: e.video_url,
    image_url: e.image_url,
  }
}

export function newSession(name: string, entries: SessionEntry[]): SessionState {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    mode: 'standard',
    cursor: { ex: 0, set: 0 },
    startedAt: Date.now(),
    restUntil: null,
    items: entries.map((en) => ({
      exercise: slim(en.exercise),
      rest: parseRest(en.rest),
      sets: Array.from({ length: Math.max(1, en.sets || 1) }, () => ({ reps: en.reps, weight: en.weight, done: false })),
    })),
  }
}

export function loadSession(): SessionState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as SessionState
    if (!s || !Array.isArray(s.items) || s.items.length === 0 || !s.key) return null
    return s
  } catch {
    return null
  }
}

export function saveSession(s: SessionState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
  } catch (err) {
    console.error('could not persist session', err)
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* storage unavailable */
  }
}

/**
 * Every (exercise, set) in the order the mode walks them. Standard finishes all
 * sets of one exercise before the next; circuit does one set of each exercise per
 * round, skipping exercises that have fewer sets.
 */
export function steps(items: SessionItem[], mode: Mode): Cursor[] {
  const out: Cursor[] = []
  if (mode === 'standard') {
    items.forEach((it, ex) => it.sets.forEach((_, set) => out.push({ ex, set })))
  } else {
    const rounds = Math.max(0, ...items.map((it) => it.sets.length))
    for (let set = 0; set < rounds; set++) {
      items.forEach((it, ex) => set < it.sets.length && out.push({ ex, set }))
    }
  }
  return out
}

const same = (a: Cursor, b: Cursor) => a.ex === b.ex && a.set === b.set

/** The next unlogged step after the cursor, wrapping to earlier gaps. Null when all are logged. */
export function nextOpen(items: SessionItem[], mode: Mode, from: Cursor): Cursor | null {
  const order = steps(items, mode)
  const i = order.findIndex((c) => same(c, from))
  const after = [...order.slice(i + 1), ...order.slice(0, Math.max(0, i + 1))]
  return after.find((c) => !items[c.ex].sets[c.set].done) ?? null
}

/** The neighbouring step (logged or not), for the prev/next buttons. */
export function neighbour(items: SessionItem[], mode: Mode, from: Cursor, dir: 1 | -1): Cursor | null {
  const order = steps(items, mode)
  const i = order.findIndex((c) => same(c, from))
  return order[i + dir] ?? null
}

/** First unlogged step in mode order, or the first step. */
export function firstOpen(items: SessionItem[], mode: Mode): Cursor {
  const order = steps(items, mode)
  return order.find((c) => !items[c.ex].sets[c.set].done) ?? order[0] ?? { ex: 0, set: 0 }
}

export function countSets(items: SessionItem[]) {
  let done = 0
  let total = 0
  for (const it of items) {
    for (const s of it.sets) {
      total++
      if (s.done) done++
    }
  }
  return { done, total }
}
