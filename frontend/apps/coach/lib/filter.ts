import { useMemo } from 'react'
import type { Exercise, Source } from './types'
import { useVocab } from './vocab'

export interface ExerciseFilter {
  q: string
  bodyPart: string
  gear: string
  source: '' | Source
}

export const emptyFilter: ExerciseFilter = { q: '', bodyPart: '', gear: '', source: '' }

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

/**
 * Filters the library client-side. Search matches the name, the anatomy (raw and
 * translated) and the hockey notes; every word must match somewhere.
 */
export function useFilteredExercises(list: Exercise[] | undefined, f: ExerciseFilter): Exercise[] {
  const v = useVocab()

  const indexed = useMemo(
    () =>
      (list ?? []).map((e) => ({
        e,
        hay: norm(
          [
            e.name,
            e.body_part,
            e.target,
            v.bodyPart(e.body_part),
            v.target(e.target),
            e.hockey_benefit,
            ...(e.equipment ?? []).map((q) => v.gear(q)),
          ].join(' '),
        ),
      })),
    [list, v],
  )

  return useMemo(() => {
    const words = norm(f.q).split(/\s+/).filter(Boolean)
    return indexed
      .filter(({ e, hay }) => {
        if (f.source && e.source !== f.source) return false
        if (f.bodyPart && e.body_part !== f.bodyPart) return false
        if (f.gear && !(e.equipment ?? []).some((q) => q.key === f.gear)) return false
        return words.every((w) => hay.includes(w))
      })
      .map(({ e }) => e)
  }, [indexed, f])
}

/** Distinct body parts and gear keys present in a list, for filter menus. */
export function useFilterOptions(list: Exercise[] | undefined) {
  return useMemo(() => {
    const parts = new Set<string>()
    const gear = new Map<string, { key: string; name: string }>()
    for (const e of list ?? []) {
      if (e.body_part) parts.add(e.body_part)
      for (const q of e.equipment ?? []) if (q.key) gear.set(q.key, q)
    }
    return { parts: [...parts].sort(), gear: [...gear.values()] }
  }, [list])
}
