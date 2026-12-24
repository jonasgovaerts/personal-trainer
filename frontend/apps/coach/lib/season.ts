// A hockey season: one week that repeats until the season ends. The iOS Coach app
// makes the same sessions (jg-hub ios/JGKit SeasonPlan.swift), so the titles and the
// marker below are shared data, not interface text: keep both in step.
import { addDays } from 'date-fns'
import { localDate, parseDate } from '@shared/format'
import type { PlannedSession, PlanSessionDraft, TrainingSummary } from './types'

export type SeasonDay = 'strength' | 'practice' | 'game' | 'run' | 'choice' | 'rest' | 'nothing'
export const SEASON_DAYS: SeasonDay[] = ['strength', 'practice', 'game', 'run', 'choice', 'rest', 'nothing']

export interface Season {
  name: string
  start: string
  end: string
  /** Monday first. */
  days: SeasonDay[]
  strengthMin: number
  routineId: number | null
  practiceMin: number
  runKm: number
}

export type SeasonSession = PlanSessionDraft & { routine_id?: number | null }

const GAME_MIN = 90
const MARKER = 'Gekozen uit: wedstrijd of loop'
const CHOICE_TITLE = 'Wedstrijd of loop'

/** From tomorrow to the end of March (the next one when that is under four weeks away). */
export function proposeSeason(today = new Date()): Season {
  const start = addDays(today, 1)
  let end = new Date(today.getFullYear(), 2, 31)
  while (end.getTime() - start.getTime() < 28 * 86400000) end = new Date(end.getFullYear() + 1, 2, 31)
  return {
    name: 'Hockeyseizoen',
    start: localDate(start),
    end: localDate(end),
    days: ['strength', 'practice', 'practice', 'rest', 'choice', 'choice', 'choice'],
    strengthMin: 45,
    routineId: null,
    practiceMin: 75,
    runKm: 5,
  }
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
const km = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')

/** An easy run at the easy pace zone (6:10-7:10 per km when it is not known). */
export function easyRun(date: string, distance: number, zones?: TrainingSummary['pace_zones']): SeasonSession {
  const easy = zones?.find((z) => z.name === 'easy') ?? { fast: 370, slow: 430 }
  return {
    date,
    sport: 'running',
    title: `Rustige loop ${km(distance)} km`,
    duration_min: Math.round((distance * (easy.fast + easy.slow)) / 120),
    distance_km: distance,
    intensity: 'easy',
    notes: `${km(distance)} km · ${clock(easy.fast)}–${clock(easy.slow)} /km`,
  }
}

const session = (date: string, sport: SeasonSession['sport'], title: string, min: number, intensity: SeasonSession['intensity']): SeasonSession => ({
  date,
  sport,
  title,
  duration_min: min,
  distance_km: 0,
  intensity,
  notes: '',
})

export function seasonSessions(s: Season, zones?: TrainingSummary['pace_zones']): SeasonSession[] {
  const out: SeasonSession[] = []
  for (let d = parseDate(s.start); localDate(d) <= s.end; d = addDays(d, 1)) {
    const date = localDate(d)
    switch (s.days[(d.getDay() + 6) % 7]) {
      case 'strength':
        out.push({ ...session(date, 'strength', 'Krachttraining', s.strengthMin, 'moderate'), routine_id: s.routineId })
        break
      case 'practice':
        out.push(session(date, 'hockey', 'Hockeytraining', s.practiceMin, 'hard'))
        break
      case 'game':
        out.push(session(date, 'hockey', 'Wedstrijd', GAME_MIN, 'race'))
        break
      case 'run':
        out.push(easyRun(date, s.runKm, zones))
        break
      case 'choice':
        out.push(session(date, 'choice', CHOICE_TITLE, 0, ''))
        break
      case 'rest':
        out.push(session(date, 'rest', 'Rustdag', 0, ''))
        break
    }
  }
  return out
}

export type Choice = 'game' | 'run' | 'rest' | 'undecided'

/** A weekend session that was "game or run" and is decided but not done: it can change again. */
export const canChooseAgain = (s: PlannedSession) => !s.completed && s.sport !== 'choice' && s.notes.includes(MARKER)

/** What a "game or run" session becomes (body of PUT /api/plan/{id}). */
export function chosen(s: PlannedSession, c: Choice, zones?: TrainingSummary['pace_zones']): SeasonSession {
  const date = s.date.slice(0, 10)
  switch (c) {
    case 'game':
      return { ...session(date, 'hockey', 'Wedstrijd', GAME_MIN, 'race'), notes: MARKER }
    case 'rest':
      return { ...session(date, 'rest', 'Rustdag', 0, ''), notes: MARKER }
    case 'undecided':
      return session(date, 'choice', CHOICE_TITLE, 0, '')
    case 'run': {
      const run = easyRun(date, 5, zones)
      return { ...run, notes: `${run.notes}\n${MARKER}` }
    }
  }
}
