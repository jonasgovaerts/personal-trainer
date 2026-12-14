import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@shared/cn'
import { Tag } from '@shared/ui'
import type { Exercise } from '../lib/types'
import { useVocab } from '../lib/vocab'
import { BodyGlyph } from './BodyGlyph'

/** Source marker: hockey exercises carry the red line, custom ones a blue tag. */
export function SourceTag({ source }: { source: Exercise['source'] }) {
  const { t } = useTranslation()
  if (source === 'hockey') return <Tag tone="blueline">{t('source.hockey')}</Tag>
  if (source === 'custom') return <Tag tone="blueline">{t('source.custom')}</Tag>
  return null
}

export function anatomyLine(e: Pick<Exercise, 'body_part' | 'target'>, v: ReturnType<typeof useVocab>) {
  const part = v.bodyPart(e.body_part)
  const target = v.target(e.target)
  if (!target || target.toLowerCase() === part.toLowerCase()) return part
  return part ? `${part}, ${target}` : target
}

/** A typographic exercise tile: line figure, condensed name, anatomy and gear. */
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
  const gear = e.equipment ?? []
  return (
    <div className={cn('relative flex border border-line bg-board transition-colors hover:border-ink/50', className)}>
      {e.source === 'hockey' && <span className="absolute inset-y-0 left-0 w-[3px] bg-blueline" aria-hidden />}
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 gap-3 p-3 pl-4 text-left">
        <span className="flex h-16 w-11 shrink-0 items-center justify-center border border-line bg-ice">
          <BodyGlyph part={e.body_part} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-display text-[19px] font-semibold uppercase leading-[1.05]">{e.name}</span>
          <span className="mt-1 block truncate text-[13px] text-muted">{anatomyLine(e, v)}</span>
          <span className="mt-2 flex flex-wrap gap-1">
            <SourceTag source={e.source} />
            {gear.slice(0, 2).map((q) => (
              <Tag key={q.id}>{v.gear(q)}</Tag>
            ))}
            {gear.length > 2 && <Tag>+{gear.length - 2}</Tag>}
          </span>
        </span>
      </button>
      {aside && <div className="flex shrink-0 items-center pr-2">{aside}</div>}
    </div>
  )
}
