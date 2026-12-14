// Rink scoreboard UI kit. Hard edges (2px max), hairline rules, condensed type
// for anything you'd read off a board, Barlow for everything you'd read in a
// program. Red is the goal light: use it for the one action or alarm on screen.
import {
  forwardRef,
  useEffect,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '../cn'

/* ------------------------------------------------------------------ buttons */

type ButtonVariant = 'primary' | 'goal' | 'line' | 'ghost' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  icon?: ReactNode
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-ice hover:bg-ink/90 border border-ink',
  goal: 'bg-goal text-white hover:bg-goal/90 border border-goal',
  line: 'bg-transparent text-ink border border-ink/80 hover:bg-ink hover:text-ice',
  ghost: 'bg-transparent text-ink border border-transparent hover:border-line hover:bg-board',
  danger: 'bg-transparent text-goal border border-goal/60 hover:bg-goal hover:text-white',
}

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-10 px-4 text-[15px] gap-2',
  lg: 'h-12 px-6 text-[17px] gap-2.5',
}

/** Button look for links (`<a className={buttonClasses('goal')}>`). */
export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className?: string) {
  return cn(
    'inline-flex shrink-0 select-none items-center justify-center rounded font-display font-semibold uppercase tracking-board transition-colors',
    'disabled:cursor-not-allowed disabled:opacity-40',
    buttonVariants[variant],
    buttonSizes[size],
    className,
  )
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={buttonClasses(variant, size, className)}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
})

export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: 'default' | 'danger' }
>(function IconButton({ label, tone = 'default', className, children, type = 'button', ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-transparent text-muted transition-colors',
        'hover:border-line hover:bg-board hover:text-ink disabled:opacity-40',
        tone === 'danger' && 'hover:border-goal/40 hover:text-goal',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
})

/* ------------------------------------------------------------------- fields */

const inputBase =
  'w-full rounded border border-line bg-board px-3 text-[15px] text-ink placeholder:text-muted/70 ' +
  'transition-colors focus:border-blueline focus:outline-none focus:ring-1 focus:ring-blueline ' +
  'disabled:opacity-50'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={cn(inputBase, 'h-11', className)} {...rest} />
})

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <select ref={ref} className={cn(inputBase, 'h-11 pr-8', className)} {...rest}>
      {children}
    </select>
  )
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={cn(inputBase, 'min-h-24 py-2.5', className)} {...rest} />
  },
)

/** Label + control + optional hint. Pass a render function to get the id. */
export function Field({
  label,
  hint,
  unit,
  className,
  children,
}: {
  label: ReactNode
  hint?: ReactNode
  unit?: string
  className?: string
  children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="flex items-baseline justify-between text-[13px] font-medium text-muted">
        <span>{label}</span>
        {unit && <span className="num text-xs">{unit}</span>}
      </label>
      {children(id)}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  )
}

/* ------------------------------------------------------------------- layout */

export function PageHeader({
  title,
  kicker,
  actions,
  className,
}: {
  title: ReactNode
  kicker?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <header className={cn('mb-6 flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-3', className)}>
      <div className="min-w-0">
        {kicker && <p className="mb-1 text-sm text-muted">{kicker}</p>}
        <h1 className="font-display text-[34px] font-bold uppercase leading-[0.95] tracking-[0.01em] sm:text-[44px]">
          {title}
        </h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

/** A white board section with a hairline frame. */
export function Panel({
  title,
  action,
  className,
  bodyClassName,
  children,
  as: Tag = 'section',
}: {
  title?: ReactNode
  action?: ReactNode
  className?: string
  bodyClassName?: string
  children: ReactNode
  as?: 'section' | 'div' | 'article'
}) {
  return (
    <Tag className={cn('rounded border border-line bg-board', className)}>
      {(title || action) && (
        <div className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-2">
          {title && <h2 className="font-display text-[17px] font-semibold uppercase tracking-board">{title}</h2>}
          {action}
        </div>
      )}
      <div className={cn('p-4', bodyClassName)}>{children}</div>
    </Tag>
  )
}

/** Section divider: label then a hairline to the edge, like a game program. */
export function Rule({ children, className }: { children: ReactNode; className?: string }) {
  return <h3 className={cn('rule-heading my-4', className)}>{children}</h3>
}

/* -------------------------------------------------------------------- data */

export function Stat({
  label,
  value,
  unit,
  sub,
  tone = 'ink',
  size = 'md',
  className,
}: {
  label: ReactNode
  value: ReactNode
  unit?: ReactNode
  sub?: ReactNode
  tone?: 'ink' | 'goal' | 'blueline' | 'good' | 'muted'
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const tones = { ink: 'text-ink', goal: 'text-goal', blueline: 'text-blueline', good: 'text-good', muted: 'text-muted' }
  const sizes = { sm: 'text-2xl', md: 'text-[34px]', lg: 'text-[56px] sm:text-[72px]' }
  return (
    <div className={cn('min-w-0', className)}>
      <div className="board-label text-muted">{label}</div>
      <div className={cn('num flex items-baseline gap-1 font-bold leading-none', sizes[size], tones[tone])}>
        <span>{value}</span>
        {unit && <span className="text-[0.42em] font-semibold text-muted">{unit}</span>}
      </div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  )
}

/**
 * Linear progress against a goal. The fill turns red past 100% so an overshoot
 * reads at a glance; `tick` marks the goal when max is larger than the goal.
 */
export function Meter({
  value,
  goal,
  label,
  unit,
  tone = 'ink',
  className,
}: {
  value: number
  goal: number
  label?: ReactNode
  unit?: string
  tone?: 'ink' | 'blueline' | 'good'
  className?: string
}) {
  const pct = goal > 0 ? (value / goal) * 100 : 0
  const over = pct > 100
  const fills = { ink: 'bg-ink', blueline: 'bg-blueline', good: 'bg-good' }
  return (
    <div className={cn('min-w-0', className)}>
      {label !== undefined && (
        <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px]">
          <span className="font-medium text-muted">{label}</span>
          <span className="num text-[15px] font-semibold">
            <span className={over ? 'text-goal' : 'text-ink'}>{Math.round(value)}</span>
            <span className="text-muted"> / {Math.round(goal)}</span>
            {unit && <span className="ml-0.5 text-xs text-muted">{unit}</span>}
          </span>
        </div>
      )}
      <div
        className="relative h-2 overflow-hidden bg-line"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={Math.round(value)}
      >
        <div
          className={cn('h-full transition-[width] duration-500', over ? 'bg-goal' : fills[tone])}
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>
    </div>
  )
}

/** Small block tag. */
export function Tag({
  children,
  tone = 'line',
  className,
}: {
  children: ReactNode
  tone?: 'line' | 'ink' | 'goal' | 'blueline' | 'good'
  className?: string
}) {
  const tones = {
    line: 'border-line text-muted',
    ink: 'border-ink bg-ink text-ice',
    goal: 'border-goal/50 text-goal',
    blueline: 'border-blueline/50 text-blueline',
    good: 'border-good/50 text-good',
  }
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center whitespace-nowrap rounded-sm border px-2 font-display text-[13px] font-medium',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

/** Segmented control (tabs, modes, filters). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = 'md',
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
  className?: string
  size?: 'sm' | 'md'
}) {
  return (
    <div role="tablist" className={cn('inline-flex rounded border border-ink/80 p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-sm font-display font-semibold uppercase tracking-board transition-colors',
            size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3.5 text-sm',
            o.value === value ? 'bg-ink text-ice' : 'text-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Empty({
  title,
  children,
  action,
  className,
}: {
  title: ReactNode
  children?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-start gap-3 border border-dashed border-line px-5 py-8', className)}>
      <p className="font-display text-xl font-semibold uppercase">{title}</p>
      {children && <div className="max-w-prose text-sm text-muted">{children}</div>}
      {action}
    </div>
  )
}

export function Spinner({ className, label }: { className?: string; label?: string }) {
  const { t } = useTranslation()
  return (
    <div className={cn('flex items-center gap-2 py-8 text-sm text-muted', className)} role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      <span>{label ?? t('common.loading')}</span>
    </div>
  )
}

/* ------------------------------------------------------------------ dialogs */

/**
 * Modal that docks to the bottom on phones and centres on larger screens.
 * Escape and the backdrop close it.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  const { t } = useTranslation()
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
          <motion.div
            className="absolute inset-0 bg-sb/60"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            className={cn(
              'relative flex max-h-[92dvh] w-full flex-col border-t-4 border-goal bg-board shadow-lift sm:rounded sm:border sm:border-t-4 sm:border-line sm:border-t-goal',
              wide ? 'sm:max-w-3xl' : 'sm:max-w-lg',
            )}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: 'tween', duration: 0.18 }}
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
              <h2 className="font-display text-xl font-bold uppercase">{title}</h2>
              <IconButton label={t('common.close')} onClick={onClose}>
                <X className="h-5 w-5" />
              </IconButton>
            </div>
            <div className="scroll-thin flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer && (
              <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
