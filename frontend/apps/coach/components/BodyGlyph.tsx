import { cn } from '@shared/cn'

// A simple figure with the trained body part drawn heavier, used as artwork
// when an exercise has no image. Neutral greys only: the colour palette is
// reserved for meanings (see the brief), and body parts aren't one of them.

type Segment =
  | 'head'
  | 'neck'
  | 'shoulders'
  | 'chest'
  | 'spine'
  | 'waist'
  | 'upperArms'
  | 'lowerArms'
  | 'upperLegs'
  | 'lowerLegs'

const SEGMENTS: Record<Segment, string> = {
  head: 'M16 1.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7z',
  neck: 'M16 8.5V11.5',
  shoulders: 'M9 12.5H23',
  chest: 'M11 12.5V21.5H21V12.5',
  spine: 'M16 12.5V28',
  waist: 'M12 21.5L12.5 28H19.5L20 21.5',
  upperArms: 'M9 12.5L7 21M23 12.5L25 21',
  lowerArms: 'M7 21L6 29M25 21L26 29',
  upperLegs: 'M13 28L12.5 38M19 28L19.5 38',
  lowerLegs: 'M12.5 38L12 46.5M19.5 38L20 46.5',
}

const FOCUS: Record<string, Segment[]> = {
  back: ['chest', 'spine'],
  chest: ['chest'],
  shoulders: ['shoulders'],
  neck: ['neck'],
  waist: ['waist'],
  'upper arms': ['upperArms'],
  'lower arms': ['lowerArms'],
  'upper legs': ['upperLegs'],
  'lower legs': ['lowerLegs'],
  cardio: ['head', 'neck', 'shoulders', 'chest', 'waist', 'upperArms', 'lowerArms', 'upperLegs', 'lowerLegs'],
}

export function BodyGlyph({ part, className }: { part?: string; className?: string }) {
  const focus = new Set(FOCUS[part ?? ''] ?? [])
  const order = Object.keys(SEGMENTS) as Segment[]
  return (
    <svg viewBox="0 0 32 48" className={cn('h-12 w-8', className)} fill="none" aria-hidden>
      {order
        .filter((s) => !focus.has(s) && s !== 'spine')
        .map((s) => (
          <path key={s} d={SEGMENTS[s]} className="stroke-label3" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        ))}
      {order
        .filter((s) => focus.has(s))
        .map((s) => (
          <path key={s} d={SEGMENTS[s]} className="stroke-label2" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        ))}
    </svg>
  )
}
