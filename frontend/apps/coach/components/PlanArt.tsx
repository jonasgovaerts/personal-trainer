import type { ReactNode } from 'react'
import { Dumbbell, Footprints, PersonStanding, Target } from 'lucide-react'
import { cn } from '@shared/cn'
import { tone as toneClass, type Tone } from '@shared/ui'
import type { PlanCategory } from '../lib/plans'

/**
 * One colour per plan category, picked once from the tones that carry no
 * other meaning in the apps (pink, green, yellow) plus indigo, which only
 * means "fat" inside the food app and never shows up in coach. Use these
 * everywhere a category is shown; don't colour categories any other way.
 *   Full body  -> pink
 *   Lower body -> green
 *   Upper body -> indigo
 *   Core       -> yellow
 */
export const CATEGORY_LOOK: Record<PlanCategory, { tone: Tone; icon: ReactNode }> = {
  full: { tone: 'pink', icon: <PersonStanding strokeWidth={2} /> },
  lower: { tone: 'green', icon: <Footprints strokeWidth={2} /> },
  upper: { tone: 'indigo', icon: <Dumbbell strokeWidth={2} /> },
  core: { tone: 'yellow', icon: <Target strokeWidth={2} /> },
}

/**
 * Artwork for a plan card: a solid block in the category colour with its
 * glyph, as Fitness+ shows a workout type. Greys out when the plan is locked.
 */
export function PlanArt({
  category,
  locked,
  className,
  children,
}: {
  category: PlanCategory
  locked?: boolean
  className?: string
  children?: ReactNode
}) {
  const look = CATEGORY_LOOK[category]
  return (
    <div
      className={cn(
        'relative overflow-hidden',
        locked ? 'bg-label3/60 text-white dark:bg-fill dark:text-label2' : toneClass.bg[look.tone],
        // White on system yellow is unreadable; Apple sets dark text on it.
        !locked && (look.tone === 'yellow' ? 'text-black/85' : 'text-white'),
        className,
      )}
    >
      <span className="absolute -bottom-6 -right-4 opacity-25 [&_svg]:h-36 [&_svg]:w-36 [&_svg]:stroke-[1.5]" aria-hidden>
        {look.icon}
      </span>
      {children}
    </div>
  )
}
