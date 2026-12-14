import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { LogOut } from 'lucide-react'
import { appUrl, logoutUrl, type Service } from './api'
import { cn } from './cn'
import { changeLanguage, locale } from './i18n'
import { getTheme, setTheme, type Theme } from './prefs'
import { useSession } from './session'
import { Segmented } from './ui'

/* ---------------------------------------------------------------- scoreboard */

export interface BoardItem {
  label: string
  value: ReactNode
  /** e.g. "/ 2500" shown dimmer after the value. */
  of?: ReactNode
  alarm?: boolean
}

const BoardContext = createContext<(items: BoardItem[]) => void>(() => {})

/** Put live numbers on the scoreboard while the calling page is mounted. */
export function useScoreboard(items: BoardItem[]) {
  const set = useContext(BoardContext)
  const key = JSON.stringify(items.map((i) => [i.label, String(i.value), String(i.of ?? ''), i.alarm]))
  useEffect(() => {
    set(items)
    return () => set([])
  }, [key, set])
}

/* --------------------------------------------------------------------- shell */

export interface NavItem {
  to: string
  label: string
  icon: ReactNode
  end?: boolean
}

const APPS: Service[] = ['core', 'food', 'coach']

export function AppShell({ app, nav, children }: { app: Service; nav: NavItem[]; children: ReactNode }) {
  const { t } = useTranslation()
  const [board, setBoard] = useState<BoardItem[]>([])

  useEffect(() => {
    document.title = `${t(`app.${app}`)} · Personal Trainer`
  }, [app, t])

  return (
    <BoardContext.Provider value={setBoard}>
      <div className="flex min-h-dvh flex-col">
        <Scoreboard app={app} board={board} />
        <div className="flex flex-1">
          <Rail nav={nav} />
          <main className="min-w-0 flex-1 px-4 pb-28 pt-5 sm:px-6 md:pb-12 md:pt-8 lg:px-10">
            <div className="mx-auto max-w-6xl">{children}</div>
          </main>
        </div>
        <TabBar nav={nav} />
      </div>
    </BoardContext.Provider>
  )
}

function Scoreboard({ app, board }: { app: Service; board: BoardItem[] }) {
  const { t } = useTranslation()
  const today = new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short' })
    .format(new Date())
    .replace(/\./g, '')

  return (
    <header className="sticky top-0 z-40 bg-sb text-sb-ink">
      <div className="flex h-14 items-stretch gap-2 pl-2 pr-2 pt-[env(safe-area-inset-top)] sm:pl-3 sm:pr-3">
        <nav aria-label={t('shell.switch')} className="flex items-stretch">
          {APPS.map((a) => {
            const active = a === app
            return (
              <a
                key={a}
                href={active ? '/' : appUrl(a)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex items-center px-2.5 font-display text-[17px] font-bold uppercase tracking-board transition-colors sm:px-4 sm:text-xl',
                  active ? 'text-sb-ink' : 'text-sb-dim hover:text-sb-ink',
                )}
              >
                {t(`app.${a}`)}
                {active && <span className="absolute inset-x-2.5 bottom-0 h-[3px] bg-goal sm:inset-x-4" />}
              </a>
            )
          })}
        </nav>

        <div className="ml-auto flex min-w-0 items-center gap-4 sm:gap-6">
          <BoardItems items={board} className="hidden md:flex" />
          <span className="hidden whitespace-nowrap font-display text-[15px] font-semibold uppercase tracking-board text-sb-dim lg:inline">
            {today}
          </span>
          <AccountMenu />
        </div>
      </div>
      {board.length > 0 && (
        <div className="scroll-thin overflow-x-auto border-t border-white/10 px-3 py-1.5 md:hidden">
          <BoardItems items={board} className="flex" />
        </div>
      )}
      {/* The goal line. */}
      <div className="h-[3px] bg-goal" />
    </header>
  )
}

function BoardItems({ items, className }: { items: BoardItem[]; className?: string }) {
  if (items.length === 0) return null
  return (
    <dl className={cn('items-baseline gap-5 whitespace-nowrap', className)}>
      {items.map((i) => (
        <div key={i.label} className="flex items-baseline gap-1.5">
          <dt className="font-display text-xs font-semibold uppercase tracking-board text-sb-dim">{i.label}</dt>
          <dd className="num text-xl font-bold leading-none">
            <span className={i.alarm ? 'text-goal' : 'text-sb-ink'}>{i.value}</span>
            {i.of !== undefined && <span className="text-sm font-semibold text-sb-dim"> {i.of}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function AccountMenu() {
  const { t, i18n } = useTranslation()
  const { profile } = useSession()
  const [open, setOpen] = useState(false)
  const [theme, setThemeState] = useState<Theme>(getTheme())
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const name = profile.name || profile.username
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || '?'

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t('shell.account')}
        className="flex h-9 w-9 items-center justify-center rounded border border-white/25 font-display text-[15px] font-bold text-sb-ink hover:border-sb-ink"
      >
        {initials}
      </button>
      {open && (
        <div className="absolute right-0 top-11 w-72 border border-line border-t-4 border-t-goal bg-board p-4 text-ink shadow-lift">
          <p className="font-display text-lg font-bold uppercase leading-tight">{name}</p>
          {profile.hockey_position && <p className="text-sm text-muted">{profile.hockey_position}</p>}
          <div className="mt-4 space-y-3 border-t border-line pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-muted">{t('shell.language')}</span>
              <Segmented
                size="sm"
                value={i18n.language === 'nl' ? 'nl' : 'en'}
                onChange={(v) => changeLanguage(v)}
                options={[
                  { value: 'en', label: 'EN' },
                  { value: 'nl', label: 'NL' },
                ]}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-muted">{t('shell.theme')}</span>
              <Segmented
                size="sm"
                value={theme}
                onChange={(v) => {
                  setTheme(v)
                  setThemeState(v)
                }}
                options={[
                  { value: 'light', label: t('shell.theme.light') },
                  { value: 'dark', label: t('shell.theme.dark') },
                ]}
              />
            </div>
          </div>
          <a
            href={logoutUrl()}
            className="mt-4 flex items-center gap-2 border-t border-line pt-3 text-sm font-medium text-muted hover:text-goal"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            {t('shell.signOut')}
          </a>
        </div>
      )}
    </div>
  )
}

function Rail({ nav }: { nav: NavItem[] }) {
  return (
    <nav className="sticky top-[59px] hidden h-[calc(100dvh-59px)] w-[96px] shrink-0 flex-col border-r border-line md:flex">
      {nav.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          className={({ isActive }) =>
            cn(
              'relative flex flex-col items-center gap-1 border-b border-line px-1 py-3.5 text-center font-display text-[13px] font-semibold uppercase leading-tight tracking-board transition-colors',
              isActive ? 'bg-board text-ink' : 'text-muted hover:bg-board/60 hover:text-ink',
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <span className="absolute inset-y-0 left-0 w-[3px] bg-goal" />}
              <span className="[&>svg]:h-5 [&>svg]:w-5">{n.icon}</span>
              {n.label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

function TabBar({ nav }: { nav: NavItem[] }) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 grid border-t-2 border-ink bg-board pb-[env(safe-area-inset-bottom)] md:hidden"
      style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}
    >
      {nav.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          className={({ isActive }) =>
            cn(
              'relative flex h-16 flex-col items-center justify-center gap-1 font-display text-[12px] font-semibold uppercase tracking-board',
              isActive ? 'text-ink' : 'text-muted',
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <span className="absolute inset-x-3 top-0 h-[3px] bg-goal" />}
              <span className="[&>svg]:h-5 [&>svg]:w-5">{n.icon}</span>
              <span className="max-w-full truncate px-1">{n.label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

/* -------------------------------------------------------------- boot states */

export function BootScreen({ failed }: { failed?: boolean }) {
  // Rendered before i18n-dependent context is ready, so keep it bilingual-free:
  // a plain board with a pulse, or a reload button.
  return (
    <div className="flex min-h-dvh flex-col bg-ice">
      <div className="h-14 bg-sb" />
      <div className="h-[3px] bg-goal" />
      <div className="flex flex-1 items-center justify-center p-6">
        {failed ? <BootFailed /> : <div className="h-1 w-24 animate-pulse bg-ink/30" />}
      </div>
    </div>
  )
}

function BootFailed() {
  const { t } = useTranslation()
  return (
    <div className="max-w-sm border border-line bg-board p-6">
      <p className="text-[15px]">{t('shell.offline')}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-4 h-10 bg-ink px-4 font-display font-semibold uppercase tracking-board text-ice"
      >
        {t('shell.reload')}
      </button>
    </div>
  )
}
