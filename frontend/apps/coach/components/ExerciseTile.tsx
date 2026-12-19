import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@shared/cn'
import { Badge } from '@shared/ui'
import type { Exercise } from '../lib/types'
import { useVocab } from '../lib/vocab'
import { BodyGlyph } from './BodyGlyph'

/** "Run & bike" or "Mine" capsule; library exercises get none. */
export function SourceTag({ source, className }: { source: Exercise['source']; className?: string }) {
  const { t } = useTranslation()
  if (source === 'library') return null
  return (
    <Badge tone="gray" className={className}>
      {t(`source.${source}`)}
    </Badge>
  )
}

export function anatomyLine(e: Pick<Exercise, 'body_part' | 'target'>, v: ReturnType<typeof useVocab>) {
  const part = v.bodyPart(e.body_part)
  const target = v.target(e.target)
  if (!target || target.toLowerCase() === part.toLowerCase()) return part
  return part ? `${part}, ${target}` : target
}

/**
 * The exercise's picture, or a figure with the worked body part when there is
 * none (the open dataset ships without media). Fills its box.
 */
export function ExerciseMedia({
  exercise: e,
  className,
  glyphClassName,
}: {
  exercise: Pick<Exercise, 'image_url' | 'body_part' | 'name'>
  className?: string
  glyphClassName?: string
}) {
  const [broken, setBroken] = useState(false)
  const src = e.image_url && /^https:\/\//.test(e.image_url) && !broken ? e.image_url : null
  return (
    <span className={cn('relative flex items-center justify-center overflow-hidden bg-fill/70 dark:bg-fill', className)}>
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <BodyGlyph part={e.body_part} className={glyphClassName ?? 'h-[58%] w-auto'} />
      )}
    </span>
  )
}

/** Small square thumbnail for list rows. */
export function ExerciseThumb({ exercise, size = 44 }: { exercise: Pick<Exercise, 'image_url' | 'body_part' | 'name'>; size?: number }) {
  return (
    <span style={{ width: size, height: size }} className="shrink-0">
      <ExerciseMedia exercise={exercise} className="h-full w-full rounded-md" />
    </span>
  )
}

/** Grid tile: picture on top, name and body part below. */
export function ExerciseTile({
  exercise: e,
  onOpen,
  aside,
  className,
}: {
  exercise: Exercise
  onOpen: () => void
  aside?: ReactNode
  className?: string
}) {
  const v = useVocab()
  return (
    <div className={cn('group relative flex flex-col', className)}>
      <button type="button" onClick={onOpen} className="flex flex-col text-left">
        <span className="relative block">
          <ExerciseMedia
            exercise={e}
            className="aspect-video w-full rounded-lg transition-[filter] group-hover:brightness-95 group-active:brightness-90"
          />
          {e.source !== 'library' && (
            <SourceTag source={e.source} className="material-bar absolute left-2 top-2 bg-transparent text-label shadow-thumb" />
          )}
        </span>
        <span className="mt-2 line-clamp-2 px-0.5 text-subhead font-semibold leading-tight first-letter:uppercase">{e.name}</span>
        <span className="mt-0.5 truncate px-0.5 text-footnote text-label2">{anatomyLine(e, v)}</span>
      </button>
      {aside}
    </div>
  )
}
