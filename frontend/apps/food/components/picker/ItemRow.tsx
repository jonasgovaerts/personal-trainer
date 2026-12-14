import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'

/** One tappable result line: name, a detail line, and the kcal figure. */
export function ItemRow({
  name,
  detail,
  kcal,
  kcalNote,
  image,
  onClick,
  label,
}: {
  name: string
  detail?: ReactNode
  kcal: number
  kcalNote?: string
  image?: string | null
  onClick: () => void
  label: string
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className="group flex w-full items-center gap-3 px-1 py-2.5 text-left transition-colors hover:bg-ice"
      >
        {image && <img src={image} alt="" loading="lazy" className="h-10 w-10 shrink-0 border border-line object-cover" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{name}</span>
          {detail && <span className="block truncate text-xs text-muted">{detail}</span>}
        </span>
        <span className="shrink-0 text-right">
          <span className="num block text-lg font-semibold leading-none">{Math.round(kcal)}</span>
          {kcalNote && <span className="block text-[11px] text-muted">{kcalNote}</span>}
        </span>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-line text-muted transition-colors group-hover:border-ink group-hover:text-ink">
          <Plus className="h-4 w-4" aria-hidden />
        </span>
      </button>
    </li>
  )
}
