// Small pieces the core app needs that the shared kit doesn't have (yet).
import { useEffect, useState, type ReactNode } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { cn } from '@shared/cn'
import { Card, type Tone } from '@shared/ui'

/** True while the media query matches (e.g. '(min-width: 640px)'). */
export function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => window.matchMedia?.(query).matches ?? false)
  useEffect(() => {
    const mq = window.matchMedia?.(query)
    if (!mq) return
    const on = () => setMatch(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return match
}

/**
 * A Health tile that opens another app. Card only navigates inside this app
 * (`to`) or runs a handler, so the link wraps it and draws the chevron itself.
 */
export function LinkCard({
  href,
  title,
  icon,
  tone,
  meta,
  className,
  children,
}: {
  href: string
  title: ReactNode
  icon?: ReactNode
  tone?: Tone
  meta?: ReactNode
  className?: string
  children?: ReactNode
}) {
  return (
    <a href={href} className={cn('block rounded-xl transition-transform active:scale-[0.99]', className)}>
      <Card
        title={title}
        icon={icon}
        tone={tone}
        className="h-full transition-colors hover:bg-card/80"
        action={
          <span className="flex shrink-0 items-center gap-1 text-footnote text-label2">
            {meta}
            <ChevronRight className="h-4 w-4 text-label3" strokeWidth={2.5} aria-hidden />
          </span>
        }
      >
        {children}
      </Card>
    </a>
  )
}

/**
 * A choice row in a Group (iOS "checkmark list"). Kit Row can't carry radio
 * semantics and tints its title when tappable, so this is its own button.
 */
export function CheckRow({
  title,
  subtitle,
  checked,
  onSelect,
}: {
  title: ReactNode
  subtitle?: ReactNode
  checked: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={cn(
        'relative flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-fill/40 active:bg-fill',
        'after:absolute after:bottom-0 after:left-4 after:right-0 after:h-px after:origin-bottom after:scale-y-50 after:bg-separator last:after:hidden',
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-body text-label">{title}</span>
        {subtitle && <span className="mt-0.5 block text-subhead text-label2">{subtitle}</span>}
      </span>
      <Check className={cn('h-5 w-5 shrink-0 text-tint', !checked && 'invisible')} strokeWidth={2.5} aria-hidden />
    </button>
  )
}
