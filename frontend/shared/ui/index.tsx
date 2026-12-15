// Apple-style UI kit. System font, semantic colours, inset grouped lists,
// capsule buttons, sheets with a grabber. Tint (blue) means "you can tap this";
// the other system colours each carry one meaning set by the app (rings, macros).
import {
  forwardRef,
  useContext,
  useEffect,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, PresenceContext, motion, useDragControls } from 'framer-motion'
import { ChevronDown, ChevronRight, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '../cn'
import { AccountSlot } from '../shellContext'

/** System colours a component can be tinted with. */
export type Tone = 'tint' | 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'indigo' | 'pink' | 'purple' | 'gray' | 'move' | 'exercise' | 'stand'

// Full class strings so Tailwind can see them.
const toneText: Record<Tone, string> = {
  tint: 'text-tint',
  red: 'text-red',
  orange: 'text-orange',
  yellow: 'text-yellow',
  green: 'text-green',
  teal: 'text-teal',
  indigo: 'text-indigo',
  pink: 'text-pink',
  purple: 'text-purple',
  gray: 'text-label2',
  move: 'text-move',
  exercise: 'text-exercise',
  stand: 'text-stand',
}
const toneBg: Record<Tone, string> = {
  tint: 'bg-tint',
  red: 'bg-red',
  orange: 'bg-orange',
  yellow: 'bg-yellow',
  green: 'bg-green',
  teal: 'bg-teal',
  indigo: 'bg-indigo',
  pink: 'bg-pink',
  purple: 'bg-purple',
  gray: 'bg-label3',
  move: 'bg-move',
  exercise: 'bg-exercise',
  stand: 'bg-stand',
}
const toneSoft: Record<Tone, string> = {
  tint: 'bg-tint/15 text-tint',
  red: 'bg-red/15 text-red',
  orange: 'bg-orange/15 text-orange',
  yellow: 'bg-yellow/20 text-label',
  green: 'bg-green/15 text-green',
  teal: 'bg-teal/15 text-teal',
  indigo: 'bg-indigo/15 text-indigo',
  pink: 'bg-pink/15 text-pink',
  purple: 'bg-purple/15 text-purple',
  gray: 'bg-fill text-label2',
  move: 'bg-move/15 text-move',
  exercise: 'bg-exercise/15 text-green',
  stand: 'bg-stand/15 text-stand',
}
export const tone = { text: toneText, bg: toneBg, soft: toneSoft }

/* ------------------------------------------------------------------ buttons */

/**
 * filled: the one primary action on screen. tinted: secondary actions.
 * gray: neutral. plain: text-only (toolbar/inline). destructive: delete etc.
 */
export type ButtonVariant = 'filled' | 'tinted' | 'gray' | 'plain' | 'destructive'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  icon?: ReactNode
  /** Make the button fill its container (forms, sheets on phones). */
  block?: boolean
}

const buttonVariants: Record<ButtonVariant, string> = {
  filled: 'bg-tint text-white hover:bg-tint/90 active:bg-tint/80',
  tinted: 'bg-tint/15 text-tint hover:bg-tint/20 active:bg-tint/25',
  gray: 'bg-fill text-label hover:bg-fill/80 active:bg-fill/60',
  plain: 'bg-transparent text-tint hover:bg-tint/10 active:bg-tint/15',
  destructive: 'bg-red/15 text-red hover:bg-red/20 active:bg-red/25',
}

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3.5 text-subhead gap-1.5 [&_svg]:h-4 [&_svg]:w-4',
  md: 'h-11 px-5 text-body gap-2 [&_svg]:h-[18px] [&_svg]:w-[18px]',
  lg: 'h-[50px] px-6 text-body gap-2 [&_svg]:h-5 [&_svg]:w-5',
}

/** Button look for links (`<a className={buttonClasses('filled')}>`). */
export function buttonClasses(variant: ButtonVariant = 'filled', size: ButtonSize = 'md', className?: string) {
  return cn(
    'inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold transition-colors duration-150',
    'disabled:pointer-events-none disabled:opacity-40',
    buttonVariants[variant],
    buttonSizes[size],
    variant === 'plain' && size !== 'lg' && 'px-3',
    className,
  )
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'filled', size = 'md', loading, icon, block, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses(variant, size, cn(block && 'w-full', className))}
      {...rest}
    >
      {loading ? <ActivityIndicator className={variant === 'filled' ? 'text-white' : undefined} /> : icon}
      {children}
    </button>
  )
})

/**
 * Icon-only button. `gray` is the round filled style iOS uses for close and
 * more buttons; `plain` is a bare tinted glyph. 44pt hit area either way.
 */
export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string; variant?: 'plain' | 'gray'; tone?: 'tint' | 'secondary' | 'red' }
>(function IconButton({ label, variant = 'plain', tone: t = 'tint', className, children, type = 'button', ...rest }, ref) {
  const color = { tint: 'text-tint', secondary: 'text-label2', red: 'text-red' }[t]
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'group inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-40',
        variant === 'plain' && 'hover:bg-fill/70 active:bg-fill',
        color,
        className,
      )}
      {...rest}
    >
      {variant === 'gray' ? (
        <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-fill transition-colors group-hover:bg-label3/30 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:stroke-[2.5]">
          {children}
        </span>
      ) : (
        <span className="[&_svg]:h-[22px] [&_svg]:w-[22px]">{children}</span>
      )}
    </button>
  )
})

/* ------------------------------------------------------------------- fields */

const inputBase =
  'w-full rounded-md border border-separator bg-card px-3 text-body text-label placeholder:text-label3 ' +
  'transition-[border-color,box-shadow] focus:border-tint focus:outline-none focus:ring-4 focus:ring-tint/20 ' +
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
    <div className={cn('relative', className)}>
      <select ref={ref} className={cn(inputBase, 'h-11 appearance-none pr-9')} {...rest}>
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-label2"
        aria-hidden
      />
    </div>
  )
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={cn(inputBase, 'min-h-24 py-2.5', className)} {...rest} />
  },
)

/** Label above a control, optional hint below. Pass a render function to get the id. */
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
      <label htmlFor={id} className="flex items-baseline justify-between px-1 text-footnote text-label2">
        <span>{label}</span>
        {unit && <span>{unit}</span>}
      </label>
      {children(id)}
      {hint && <p className="px-1 text-footnote text-label2">{hint}</p>}
    </div>
  )
}

/**
 * A form row inside a Group: label on the leading side, a borderless control
 * on the trailing side (like Settings and Health's profile editor).
 */
export function FieldRow({
  label,
  unit,
  children,
}: {
  label: ReactNode
  unit?: string
  children: (id: string, className: string) => ReactNode
}) {
  const id = useId()
  const control =
    'min-w-0 flex-1 bg-transparent text-right text-body text-label2 placeholder:text-label3 focus:text-label focus:outline-none appearance-none'
  return (
    <RowShell>
      <label htmlFor={id} className="shrink-0 text-body">
        {label}
      </label>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
        {children(id, control)}
        {unit && <span className="text-body text-label2">{unit}</span>}
      </div>
    </RowShell>
  )
}

/** iOS switch. */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-200 disabled:opacity-40',
        checked ? 'bg-green' : 'bg-fill dark:bg-label3/50',
        className,
      )}
    >
      <span
        className={cn(
          'h-[27px] w-[27px] rounded-full bg-white shadow-thumb transition-transform duration-200 ease-ios',
          checked && 'translate-x-5',
        )}
      />
    </button>
  )
}

/* ------------------------------------------------------------------- layout */

/**
 * Large title, like the top of every iOS app screen. When it scrolls away a
 * compact title fades into a translucent bar, as UINavigationBar does.
 */
export function PageHeader({
  title,
  kicker,
  actions,
  className,
}: {
  title: ReactNode
  /** Small line above the title, e.g. the date. */
  kicker?: ReactNode
  /** Trailing buttons, aligned with the title. */
  actions?: ReactNode
  className?: string
}) {
  const account = useContext(AccountSlot)
  const [compact, setCompact] = useState(false)
  const [sentinel, setSentinel] = useState<HTMLElement | null>(null)

  useEffect(() => {
    if (!sentinel || !('IntersectionObserver' in window)) return
    const obs = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting), { rootMargin: '-8px 0px 0px 0px' })
    obs.observe(sentinel)
    return () => obs.disconnect()
  }, [sentinel])

  return (
    <>
      <div
        aria-hidden
        className={cn(
          'material-bar hairline-b fixed inset-x-0 top-0 z-30 pt-[env(safe-area-inset-top)] transition-opacity duration-200 md:left-[264px]',
          compact ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        <p className="truncate px-16 py-[11px] text-center text-headline">{title}</p>
      </div>
      <header className={cn('mb-5 flex items-end justify-between gap-3 pt-2 md:pt-4', className)}>
        <div className="min-w-0">
          {kicker && <p className="mb-0.5 text-subhead font-semibold text-label2">{kicker}</p>}
          <h1 ref={setSentinel} className="text-large-title font-bold">
            {title}
          </h1>
        </div>
        {(actions || account) && (
          <div className="flex shrink-0 items-center gap-1 pb-0.5">
            {actions}
            {account}
          </div>
        )}
      </header>
    </>
  )
}

/** Bold section title with an optional trailing action ("Show All", "Edit"). */
export function SectionTitle({
  children,
  action,
  className,
}: {
  children: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('mb-2.5 mt-8 flex items-baseline justify-between gap-3 first:mt-0', className)}>
      <h2 className="text-title3 font-bold">{children}</h2>
      {action}
    </div>
  )
}

/**
 * Inset grouped list: a rounded white block of rows, with an optional small
 * header above and footer note below.
 */
export function Group({
  header,
  footer,
  action,
  className,
  children,
}: {
  header?: ReactNode
  footer?: ReactNode
  /** Trailing control on the header line. */
  action?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn('mb-7', className)}>
      {(header || action) && (
        <div className="mb-1.5 flex min-h-[22px] items-end justify-between gap-2 px-4">
          {header && <h3 className="text-footnote text-label2">{header}</h3>}
          {action}
        </div>
      )}
      <div className="overflow-hidden rounded-lg bg-card">{children}</div>
      {footer && <p className="mt-1.5 px-4 text-footnote text-label2">{footer}</p>}
    </section>
  )
}

/** Separator inset from the leading edge, hidden on the last row. */
const rowSeparator =
  'after:absolute after:bottom-0 after:right-0 after:h-px after:origin-bottom after:scale-y-50 after:bg-separator last:after:hidden'

function RowShell({ children }: { children: ReactNode }) {
  return <div className={cn('relative flex min-h-11 items-center gap-3 px-4 py-2.5 after:left-4', rowSeparator)}>{children}</div>
}

/** The small rounded-square glyph tile Settings uses in front of a row. */
export function IconTile({ tone: t = 'tint', children, size = 29 }: { tone?: Tone; children: ReactNode; size?: number }) {
  return (
    <span
      className={cn('flex shrink-0 items-center justify-center rounded-[7px] text-white [&_svg]:h-[62%] [&_svg]:w-[62%]', toneBg[t])}
      style={{ width: size, height: size }}
      aria-hidden
    >
      {children}
    </span>
  )
}

export interface RowProps {
  title: ReactNode
  subtitle?: ReactNode
  /** Leading glyph. Wrap in IconTile for the Settings look, or pass a bare icon/thumbnail. */
  icon?: ReactNode
  /** Trailing secondary text. */
  value?: ReactNode
  /** Trailing control (Toggle, button). Replaces the chevron. */
  accessory?: ReactNode
  /** Show a disclosure chevron. Defaults to true when the row navigates. */
  chevron?: boolean
  destructive?: boolean
  /** Centre the title (for lone action rows like "Sign Out"). */
  center?: boolean
  onClick?: () => void
  to?: string
  href?: string
  disabled?: boolean
  className?: string
}

/** One row of a Group. Navigates (`to`/`href`), acts (`onClick`) or just shows. */
export function Row({
  title,
  subtitle,
  icon,
  value,
  accessory,
  chevron,
  destructive,
  center,
  onClick,
  to,
  href,
  disabled,
  className,
}: RowProps) {
  const interactive = !!(onClick || to || href)
  const showChevron = chevron ?? !!(to || href)
  const body = (
    <>
      {icon}
      <span className={cn('min-w-0 flex-1', center && 'text-center')}>
        <span className={cn('block truncate text-body', destructive ? 'text-red' : interactive && !showChevron && !value ? 'text-tint' : 'text-label')}>
          {title}
        </span>
        {subtitle && <span className="mt-0.5 block text-subhead text-label2">{subtitle}</span>}
      </span>
      {value !== undefined && value !== null && (
        <span className="num max-w-[50%] shrink-0 truncate text-right text-body text-label2">{value}</span>
      )}
      {accessory}
      {showChevron && !accessory && <ChevronRight className="-mr-1 h-[18px] w-[18px] shrink-0 text-label3" strokeWidth={2.5} aria-hidden />}
    </>
  )
  const cls = cn(
    'relative flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left',
    rowSeparator,
    icon ? 'after:left-[60px]' : 'after:left-4',
    interactive && 'transition-colors hover:bg-fill/40 active:bg-fill',
    disabled && 'pointer-events-none opacity-40',
    className,
  )
  if (to) return <Link to={to} className={cls}>{body}</Link>
  if (href) return <a href={href} className={cls}>{body}</a>
  if (onClick) return <button type="button" onClick={onClick} disabled={disabled} className={cls}>{body}</button>
  return <div className={cls}>{body}</div>
}

/**
 * A summary tile, as in Health: a coloured title line with icon, a meta note
 * on the right, then content (usually a big number or a small chart).
 */
export function Card({
  title,
  icon,
  tone: t = 'tint',
  meta,
  action,
  to,
  onClick,
  className,
  children,
}: {
  title?: ReactNode
  icon?: ReactNode
  tone?: Tone
  /** Right side of the title line: a time, "Today", etc. */
  meta?: ReactNode
  /** Right side control; replaces meta and the chevron. */
  action?: ReactNode
  to?: string
  onClick?: () => void
  className?: string
  children?: ReactNode
}) {
  const nav = !!(to || onClick)
  const head = (title || meta || action) && (
    <div className="mb-2 flex min-h-[22px] items-center justify-between gap-2">
      {title && (
        <span className={cn('flex min-w-0 items-center gap-1.5 text-subhead font-semibold [&_svg]:h-[18px] [&_svg]:w-[18px]', toneText[t])}>
          {icon}
          <span className="truncate">{title}</span>
        </span>
      )}
      {action ?? (
        <span className="flex shrink-0 items-center gap-1 text-footnote text-label2">
          {meta}
          {nav && <ChevronRight className="h-4 w-4 text-label3" strokeWidth={2.5} aria-hidden />}
        </span>
      )}
    </div>
  )
  const cls = cn('block rounded-xl bg-card p-4 text-left', nav && 'transition-colors hover:bg-card/80 active:scale-[0.99]', className)
  if (to)
    return (
      <Link to={to} className={cls}>
        {head}
        {children}
      </Link>
    )
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cn(cls, 'w-full')}>
        {head}
        {children}
      </button>
    )
  return (
    <section className={cls}>
      {head}
      {children}
    </section>
  )
}

/* -------------------------------------------------------------------- data */

/** A big rounded number with its unit, Health-style ("2,140 kcal"). */
export function Stat({
  label,
  value,
  unit,
  sub,
  tone: t,
  size = 'md',
  className,
}: {
  label?: ReactNode
  value: ReactNode
  unit?: ReactNode
  sub?: ReactNode
  tone?: Tone
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const sizes = { sm: 'text-title3', md: 'text-title1', lg: 'text-[44px] leading-[48px]' }
  return (
    <div className={cn('min-w-0', className)}>
      {label && <div className="mb-0.5 text-footnote text-label2">{label}</div>}
      <div className={cn('num flex items-baseline gap-1 font-bold', sizes[size], t ? toneText[t] : 'text-label')}>
        <span>{value}</span>
        {unit && <span className="text-subhead font-semibold text-label2">{unit}</span>}
      </div>
      {sub && <div className="mt-0.5 text-footnote text-label2">{sub}</div>}
    </div>
  )
}

/** Capsule progress bar against a goal, with an optional "value / goal" line. */
export function ProgressBar({
  value,
  goal,
  label,
  unit,
  tone: t = 'tint',
  className,
}: {
  value: number
  goal: number
  label?: ReactNode
  unit?: string
  tone?: Tone
  className?: string
}) {
  const pct = goal > 0 ? (value / goal) * 100 : 0
  return (
    <div className={cn('min-w-0', className)}>
      {label !== undefined && (
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <span className="text-subhead">{label}</span>
          <span className="num text-subhead text-label2">
            <span className="font-semibold text-label">{Math.round(value)}</span> / {Math.round(goal)}
            {unit && ` ${unit}`}
          </span>
        </div>
      )}
      <div
        className="h-2 overflow-hidden rounded-full bg-fill"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={Math.round(goal)}
        aria-valuenow={Math.round(value)}
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-700 ease-ios', toneBg[t])}
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>
    </div>
  )
}

export interface RingSpec {
  value: number
  goal: number
  /** CSS colour token name, e.g. 'move'. */
  tone: Tone
  label?: string
}

/**
 * Concentric activity rings. Past 100% a ring keeps going round for a second
 * lap, drawn a shade darker so the overlap shows.
 */
export function Rings({
  rings,
  size = 160,
  stroke,
  gap = 2,
  className,
  children,
  label,
}: {
  rings: RingSpec[]
  size?: number
  stroke?: number
  gap?: number
  className?: string
  /** Content in the centre. */
  children?: ReactNode
  /** Accessible summary. */
  label?: string
}) {
  const sw = stroke ?? Math.max(8, Math.round(size / (rings.length * 2 + 3.2)))
  const [drawn, setDrawn] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(true))
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <div className={cn('relative shrink-0', className)} style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        {rings.map((ring, i) => {
          const r = size / 2 - sw / 2 - i * (sw + gap)
          if (r <= 0) return null
          const c = 2 * Math.PI * r
          const p = ring.goal > 0 ? Math.max(0, ring.value / ring.goal) : 0
          const first = Math.min(p, 1)
          const second = Math.min(Math.max(p - 1, 0), 1)
          const color = `rgb(var(--${ring.tone === 'gray' ? 'label3' : ring.tone}))`
          const arc = (frac: number, extra?: CSSProperties) =>
            frac > 0 && (
              <circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={color}
                strokeWidth={sw}
                strokeLinecap="round"
                strokeDasharray={c}
                strokeDashoffset={drawn ? c * (1 - frac) : c}
                style={{ transition: 'stroke-dashoffset 1s cubic-bezier(0.32, 0.72, 0, 1)', ...extra }}
              />
            )
          return (
            <g key={i}>
              <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={0.18} strokeWidth={sw} />
              {arc(first)}
              {arc(second, { filter: 'brightness(0.78)' })}
            </g>
          )
        })}
      </svg>
      {children && <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>}
    </div>
  )
}

/** Small capsule label. */
export function Badge({ children, tone: t = 'gray', className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2 text-footnote font-semibold',
        toneSoft[t],
        className,
      )}
    >
      {children}
    </span>
  )
}

/** iOS segmented control with a sliding thumb. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = 'md',
  label,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
  className?: string
  size?: 'sm' | 'md'
  /** Accessible name for the group. */
  label?: string
}) {
  const id = useId()
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn('inline-flex rounded-[9px] bg-fill p-[2px] dark:bg-[#767680]/25', className)}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative flex-1 whitespace-nowrap rounded-[7px] px-3 transition-colors',
              size === 'sm' ? 'h-7 text-footnote' : 'h-8 text-subhead',
              active ? 'font-semibold text-label' : 'font-medium text-label hover:text-label2',
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-[7px] bg-card shadow-thumb dark:bg-[#636366]"
                transition={{ type: 'spring', stiffness: 500, damping: 40 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/** "Content unavailable" view: icon, title, short note, one action. */
export function Empty({
  title,
  icon,
  children,
  action,
  className,
}: {
  title: ReactNode
  icon?: ReactNode
  children?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      {icon && <div className="mb-3 text-label3 [&_svg]:h-12 [&_svg]:w-12 [&_svg]:stroke-[1.5]">{icon}</div>}
      <p className="text-title3 font-bold">{title}</p>
      {children && <div className="mt-1.5 max-w-sm text-subhead text-label2">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/** The iOS spoked activity indicator. */
export function ActivityIndicator({ className, size = 18 }: { className?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={cn('animate-[spin_0.8s_steps(8)_infinite] text-label2', className)}
      aria-hidden
    >
      {Array.from({ length: 8 }, (_, i) => (
        <rect
          key={i}
          x="11"
          y="2"
          width="2"
          height="6"
          rx="1"
          fill="currentColor"
          opacity={0.25 + (i / 8) * 0.75}
          transform={`rotate(${i * 45} 12 12)`}
        />
      ))}
    </svg>
  )
}

export function Spinner({ className, label }: { className?: string; label?: string }) {
  const { t } = useTranslation()
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2 py-12', className)} role="status">
      <ActivityIndicator size={22} />
      {label !== '' && <span className="text-footnote text-label2">{label ?? t('common.loading')}</span>}
    </div>
  )
}

/* ------------------------------------------------------------------ dialogs */

/**
 * Sheet: slides up from the bottom on phones (grabber, swipe down to dismiss)
 * and centres as a form sheet on larger screens. Escape and the dimmed
 * backdrop close it. Content sits on the grouped background, so Groups and
 * Cards inside read as rows.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  trailing,
  wide,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  /** Bottom bar for the sheet's actions. */
  footer?: ReactNode
  /** Top-right control, e.g. a "Done" or "Add" plain button. */
  trailing?: ReactNode
  wide?: boolean
}) {
  const { t } = useTranslation()
  const drag = useDragControls()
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
            className="absolute inset-0 bg-black/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            className={cn(
              'elevated relative flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-canvas shadow-float sm:rounded-2xl',
              wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
            )}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'tween', ease: [0.32, 0.72, 0, 1], duration: 0.4 }}
            drag="y"
            dragControls={drag}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 120 || info.velocity.y > 600) onClose()
            }}
          >
            {/*
              The content stays out of the sheet's exit. framer-motion 11's
              usePresence never unregisters, so a layout/layoutId element (e.g.
              Segmented's thumb) that unmounted while the sheet was open would
              keep AnimatePresence waiting forever, leaving an invisible
              backdrop over the page that swallows every tap.
            */}
            <PresenceContext.Provider value={null}>
              <div className="shrink-0 touch-none" onPointerDown={(e) => drag.start(e)}>
                <div className="mx-auto mt-1.5 h-[5px] w-9 rounded-full bg-label3/60 sm:hidden" aria-hidden />
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-2 pb-1 pt-1 sm:pt-2">
                  <div>
                    <IconButton label={t('common.close')} variant="gray" tone="secondary" onClick={onClose}>
                      <X />
                    </IconButton>
                  </div>
                  <h2 className="truncate text-center text-headline">{title}</h2>
                  <div className="flex justify-end">{trailing}</div>
                </div>
              </div>
              <div className="scroll-thin flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-2">{children}</div>
              {footer && (
                <div className="hairline-t flex shrink-0 flex-wrap items-center justify-end gap-2 bg-canvas px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                  {footer}
                </div>
              )}
            </PresenceContext.Provider>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
