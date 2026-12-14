import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { Row } from '@shared/ui'

/** One result row: optional thumbnail, name, detail line, kcal and a tinted add glyph. */
export function ItemRow({
  name,
  detail,
  kcal,
  kcalNote,
  image,
  onClick,
}: {
  name: string
  detail?: ReactNode
  kcal: number
  kcalNote?: string
  image?: string | null
  onClick: () => void
}) {
  return (
    <Row
      onClick={onClick}
      icon={
        image ? <img src={image} alt="" loading="lazy" className="h-9 w-9 shrink-0 rounded-md bg-fill object-cover" /> : undefined
      }
      title={name}
      subtitle={detail}
      value={
        <span className="block text-right leading-tight">
          <span className="block text-body text-label">{Math.round(kcal)}</span>
          {kcalNote && <span className="block text-caption2 text-label2">{kcalNote}</span>}
        </span>
      }
      accessory={
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-tint/15 text-tint" aria-hidden>
          <Plus className="h-4 w-4" strokeWidth={2.75} />
        </span>
      }
    />
  )
}
