// Small controls the shared kit doesn't have yet, built to its look:
// an iOS search field, filter capsules, a pull-down capsule and a stepper.
// Candidates for @shared/ui once another app needs them.
import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Minus, Plus, Search, XCircle } from 'lucide-react'
import { cn } from '@shared/cn'

/** Rounded grey search field with a magnifier and a clear button, as in iOS. */
export function SearchField({
  value,
  onChange,
  placeholder,
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
  value: string
  onChange: (v: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-label2" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-10 w-full appearance-none rounded-[10px] bg-fill pl-9 pr-9 text-body text-label placeholder:text-label2 focus:outline-none focus:ring-4 focus:ring-tint/20 dark:bg-[#767680]/25 [&::-webkit-search-cancel-button]:hidden"
        {...rest}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label={t('kit.clear')}
          className="absolute right-0 top-0 flex h-10 w-10 items-center justify-center text-label3 hover:text-label2"
        >
          <XCircle className="h-[18px] w-[18px] fill-current text-label3 [&>path]:stroke-card [&>line]:stroke-card" aria-hidden />
        </button>
      )}
    </div>
  )
}

const idle = (onCard?: boolean) =>
  onCard ? 'bg-fill text-label hover:bg-label3/30 dark:bg-[#767680]/30' : 'bg-card text-label hover:bg-fill dark:bg-fill'

const capsuleBase =
  'inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3.5 text-subhead transition-colors'

/** A filter capsule: filled tint when selected, grey otherwise. */
export function Capsule({
  selected,
  onClick,
  onCard,
  children,
}: {
  selected?: boolean
  onClick: () => void
  /** Sitting on a white card rather than the grey page: use the grey fill. */
  onCard?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        capsuleBase,
        selected ? 'bg-tint font-semibold text-white' : idle(onCard),
      )}
    >
      {children}
    </button>
  )
}

/** A capsule that opens a native menu (pull-down button). */
export function CapsuleMenu<T extends string>({
  label,
  value,
  options,
  onChange,
  allLabel,
  onCard,
}: {
  onCard?: boolean
  /** Accessible name. */
  label: string
  value: T | ''
  options: { value: T; label: string }[]
  onChange: (v: T | '') => void
  /** Text shown when nothing is picked (also the first menu entry). */
  allLabel: string
}) {
  const id = useId()
  const picked = options.find((o) => o.value === value)
  return (
    <span
      className={cn(
        capsuleBase,
        'relative focus-within:ring-4 focus-within:ring-tint/30',
        picked ? 'bg-tint font-semibold text-white' : idle(onCard),
      )}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <span className="max-w-[11rem] truncate">{picked ? picked.label : allLabel}</span>
      <ChevronDown className="h-3.5 w-3.5 opacity-70" strokeWidth={2.5} aria-hidden />
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T | '')}
        className="absolute inset-0 cursor-pointer appearance-none opacity-0"
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  )
}

/** Horizontally scrolling capsule strip that bleeds to the screen edge on phones. */
export function CapsuleRow({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div role="group" aria-label={label} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:-mx-6 sm:px-6 md:mx-0 md:flex-wrap md:px-0">
      {children}
    </div>
  )
}

/**
 * Compact − value + stepper. Tap the value to type. `display` formats the
 * number; `size="lg"` is the big workout version with round buttons.
 */
/** Shrink the big stepper number as it gets longer, so "22.5" still fits. */
const bigSize = (text: string) => (text.length >= 5 ? 'text-[34px]' : text.length === 4 ? 'text-[42px]' : 'text-[52px]')

export function Stepper({
  label,
  value,
  onChange,
  step = 1,
  min = 0,
  max = 999,
  decimal,
  display,
  size = 'sm',
  typeable = true,
  className,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  step?: number
  min?: number
  max?: number
  decimal?: boolean
  display?: (v: number) => string
  size?: 'sm' | 'lg'
  typeable?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<string | null>(null)
  const clamp = (n: number) => Math.min(max, Math.max(min, n))
  const shown = display ? display(value) : String(value)
  const commit = () => {
    if (draft !== null) {
      const n = parseFloat(draft.replace(',', '.'))
      if (Number.isFinite(n)) onChange(clamp(decimal ? Math.round(n * 4) / 4 : Math.round(n)))
    }
    setDraft(null)
  }
  const lg = size === 'lg'
  const btn = cn(
    'flex shrink-0 items-center justify-center rounded-full bg-fill text-label transition-colors hover:bg-label3/30 active:scale-95 disabled:opacity-30 dark:bg-[#767680]/30',
    lg ? 'h-12 w-12 [&_svg]:h-6 [&_svg]:w-6' : 'h-8 w-8 [&_svg]:h-4 [&_svg]:w-4',
  )
  return (
    <div className={cn('flex items-center', lg ? 'gap-2' : 'gap-1', className)}>
      <button
        type="button"
        className={btn}
        onClick={() => onChange(clamp(value - step))}
        disabled={value <= min}
        aria-label={t('stepper.less', { what: label, step })}
      >
        <Minus strokeWidth={2.75} aria-hidden />
      </button>
      {typeable ? (
        <input
          type="text"
          inputMode={decimal ? 'decimal' : 'numeric'}
          aria-label={label}
          value={draft ?? shown}
          onFocus={(e) => {
            setDraft(String(value))
            requestAnimationFrame(() => e.target.select())
          }}
          onChange={(e) => setDraft(e.target.value.replace(/[^\d.,]/g, '').slice(0, 6))}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          className={cn(
            'num min-w-0 rounded-md bg-transparent text-center font-semibold text-label focus:bg-fill focus:outline-none',
            lg ? cn('w-[6.5rem] font-bold leading-[60px]', bigSize(draft ?? shown)) : 'w-10 text-body',
          )}
        />
      ) : (
        <span
          className={cn('num text-center font-semibold', lg ? cn('w-[6.5rem] font-bold leading-[60px]', bigSize(shown)) : 'min-w-10 text-body')}
          aria-label={label}
        >
          {shown}
        </span>
      )}
      <button
        type="button"
        className={btn}
        onClick={() => onChange(clamp(value + step))}
        disabled={value >= max}
        aria-label={t('stepper.more', { what: label, step })}
      >
        <Plus strokeWidth={2.75} aria-hidden />
      </button>
    </div>
  )
}
