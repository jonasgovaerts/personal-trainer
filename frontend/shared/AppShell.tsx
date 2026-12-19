import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Apple, Check, Dumbbell, HeartPulse } from 'lucide-react'
import { appUrl, logoutUrl, type Service } from './api'
import { cn } from './cn'
import { changeLanguage } from './i18n'
import { useSession } from './session'
import { AccountSlot } from './shellContext'
import { Button, Group, IconTile, Row, Segmented, Sheet, Spinner, type Tone } from './ui'

/* --------------------------------------------------------------------- shell */

export interface NavItem {
  to: string
  label: string
  icon: ReactNode
  end?: boolean
}

const APPS: Service[] = ['core', 'food', 'coach']

/** Each app's tile colour and glyph. The colour identifies the app everywhere. */
const APP_LOOK: Record<Service, { tone: Tone; icon: ReactNode }> = {
  core: { tone: 'pink', icon: <HeartPulse strokeWidth={2.25} /> },
  food: { tone: 'green', icon: <Apple strokeWidth={2.25} /> },
  coach: { tone: 'orange', icon: <Dumbbell strokeWidth={2.25} /> },
}

export function AppIcon({ app, size = 29 }: { app: Service; size?: number }) {
  return (
    <IconTile tone={APP_LOOK[app].tone} size={size}>
      {APP_LOOK[app].icon}
    </IconTile>
  )
}

/**
 * Sidebar on tablet and desktop, floating tab bar on phones. Pages bring their
 * own large title (PageHeader).
 */
export function AppShell({ app, nav, children }: { app: Service; nav: NavItem[]; children: ReactNode }) {
  const { t } = useTranslation()
  const [accountOpen, setAccountOpen] = useState(false)

  useEffect(() => {
    document.title = `${t(`app.${app}`)} – Personal Coach`
  }, [app, t])

  const avatar = <Avatar onClick={() => setAccountOpen(true)} />

  return (
    <AccountSlot.Provider value={<div className="md:hidden">{avatar}</div>}>
      <div className="min-h-dvh">
        <Sidebar app={app} nav={nav} avatar={avatar} />
        <main className="min-w-0 px-4 pb-32 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-6 md:pb-16 md:pl-[288px] md:pr-8 lg:pr-12">
          <div className="mx-auto max-w-5xl">
            {/* pages are lazy-loaded chunks */}
            <Suspense fallback={<PageLoading />}>{children}</Suspense>
          </div>
        </main>
        <TabBar nav={nav} />
        <AccountSheet app={app} open={accountOpen} onClose={() => setAccountOpen(false)} />
      </div>
    </AccountSlot.Provider>
  )
}

function initialsOf(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || '?'
  )
}

function Avatar({ onClick, size = 34 }: { onClick?: () => void; size?: number }) {
  const { t } = useTranslation()
  const { profile } = useSession()
  const initials = initialsOf(profile.name || profile.username)
  const face = (
    <span
      className="flex items-center justify-center rounded-full bg-gradient-to-b from-[#A5A5AB] to-[#86868C] font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden
    >
      {initials}
    </span>
  )
  if (!onClick) return face
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('shell.account')}
      className="flex h-11 w-11 items-center justify-center rounded-full transition-opacity hover:opacity-80"
    >
      {face}
    </button>
  )
}

function Sidebar({ app, nav, avatar }: { app: Service; nav: NavItem[]; avatar: ReactNode }) {
  const { t } = useTranslation()
  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-[264px] flex-col overflow-y-auto bg-card px-3 pb-6 pt-[max(1rem,env(safe-area-inset-top))] shadow-[inset_-0.5px_0_0_rgb(var(--separator))] md:flex">
      <div className="mb-4 flex items-center gap-2.5 pl-2 pr-0">
        <AppIcon app={app} size={30} />
        <span className="min-w-0 flex-1 truncate text-title3 font-bold">{t(`app.${app}`)}</span>
        {avatar}
      </div>

      <nav aria-label={t(`app.${app}`)} className="flex flex-col gap-0.5">
        {nav.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) =>
              cn(
                'flex h-10 items-center gap-3 rounded-md px-2.5 text-body transition-colors [&_svg]:h-5 [&_svg]:w-5',
                isActive ? 'bg-tint font-semibold text-white' : 'text-label hover:bg-fill/60 [&_svg]:text-tint',
              )
            }
          >
            {n.icon}
            <span className="truncate">{n.label}</span>
          </NavLink>
        ))}
      </nav>

      <p className="mb-1.5 mt-7 px-2.5 text-footnote font-semibold text-label2">{t('shell.apps')}</p>
      <div className="flex flex-col gap-0.5">
        {APPS.filter((a) => a !== app).map((a) => (
          <a
            key={a}
            href={appUrl(a)}
            className="flex h-10 items-center gap-3 rounded-md px-2.5 text-body text-label transition-colors hover:bg-fill/60"
          >
            <AppIcon app={a} size={22} />
            <span className="truncate">{t(`app.${a}.long`)}</span>
          </a>
        ))}
      </div>
    </aside>
  )
}

/** iOS 26-style floating tab bar. */
function TabBar({ nav }: { nav: NavItem[] }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
      <div
        className="material-bar mx-auto grid h-[62px] max-w-md rounded-full p-1 shadow-float ring-[0.5px] ring-black/5 dark:ring-white/10"
        style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}
      >
        {nav.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) =>
              cn(
                'flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-semibold leading-3 transition-colors [&_svg]:h-[22px] [&_svg]:w-[22px]',
                isActive ? 'bg-fill/80 text-tint dark:bg-white/10' : 'text-label',
              )
            }
          >
            {n.icon}
            <span className="max-w-full truncate px-0.5">{n.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

function AccountSheet({ app, open, onClose }: { app: Service; open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const { profile } = useSession()
  const name = profile.name || profile.username
  return (
    <Sheet open={open} onClose={onClose} title={t('shell.account')}>
      <div className="mb-7 flex flex-col items-center pt-2 text-center">
        <Avatar size={72} />
        <p className="mt-3 text-title2 font-bold">{name}</p>
        {profile.primary_sport && <p className="text-subhead text-label2">{t(`sport.${profile.primary_sport}`, { defaultValue: profile.primary_sport })}</p>}
      </div>

      <Group header={t('shell.apps')}>
        {APPS.map((a) => (
          <Row
            key={a}
            icon={<AppIcon app={a} />}
            title={t(`app.${a}.long`)}
            href={a === app ? undefined : appUrl(a)}
            onClick={a === app ? onClose : undefined}
            chevron={false}
            accessory={a === app ? <Check className="h-5 w-5 text-tint" strokeWidth={2.5} aria-hidden /> : undefined}
          />
        ))}
      </Group>

      <Group>
        <Row
          title={t('shell.language')}
          accessory={
            <Segmented
              size="sm"
              label={t('shell.language')}
              value={i18n.language === 'nl' ? 'nl' : 'en'}
              onChange={(v) => changeLanguage(v)}
              options={[
                { value: 'en', label: 'English' },
                { value: 'nl', label: 'Nederlands' },
              ]}
            />
          }
        />
      </Group>

      <Group>
        <Row title={t('shell.signOut')} href={logoutUrl()} chevron={false} destructive center />
      </Group>
    </Sheet>
  )
}

/* -------------------------------------------------------------- boot states */

function PageLoading() {
  return (
    <div className="flex justify-center py-24">
      <Spinner label="" />
    </div>
  )
}

export function BootScreen({ failed }: { failed?: boolean }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas p-6">
      {failed ? <BootFailed /> : <Spinner label="" />}
    </div>
  )
}

function BootFailed() {
  const { t } = useTranslation()
  return (
    <div className="flex max-w-xs flex-col items-center text-center">
      <p className="text-title3 font-bold">{t('shell.offlineTitle')}</p>
      <p className="mt-1.5 text-subhead text-label2">{t('shell.offline')}</p>
      <Button className="mt-5" onClick={() => window.location.reload()}>
        {t('shell.reload')}
      </Button>
    </div>
  )
}
