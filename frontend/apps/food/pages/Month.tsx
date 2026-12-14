import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { cn } from '@shared/cn'
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  Activity,
  BarChart3,
  Beef,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Download,
  Flame,
  Target,
} from 'lucide-react'
import { chartChrome, useChartColors } from '@shared/chart'
import { fmtDate, fmtNum, localDate, parseDate } from '@shared/format'
import { useSession } from '@shared/session'
import { ActivityIndicator, Button, Card, Empty, IconButton, PageHeader, Spinner, Stat } from '@shared/ui'
import { addDays, dayOf, sum } from '../lib/calc'
import { failText, food } from '../lib/data'
import { useGoals } from '../lib/goals'
import { useBurned, useFail } from '../lib/hooks'
import { downloadReport } from '../lib/report'
import type { Entry, Macros } from '../lib/types'

const MONTH_RE = /^\d{4}-\d{2}$/

function shiftMonth(month: string, n: number): string {
  const d = parseDate(`${month}-01`)
  d.setMonth(d.getMonth() + n)
  return localDate(d).slice(0, 7)
}

function lastDayOf(month: string): string {
  const d = parseDate(`${month}-01`)
  d.setMonth(d.getMonth() + 1, 0)
  return localDate(d)
}

function byDay(entries: Entry[]): Record<string, Macros> {
  const out: Record<string, Entry[]> = {}
  for (const e of entries) (out[dayOf(e.timestamp)] ??= []).push(e)
  return Object.fromEntries(Object.entries(out).map(([d, list]) => [d, sum(list)]))
}

export default function Month() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const fail = useFail()
  const goals = useGoals()
  const { profile } = useSession()

  const today = localDate()
  const thisMonth = today.slice(0, 7)
  const [params, setParams] = useSearchParams()
  const raw = params.get('m')
  const month = raw && MONTH_RE.test(raw) && raw < thisMonth ? raw : thisMonth
  const isThisMonth = month === thisMonth
  useEffect(() => {
    if (raw !== null && raw !== month) setParams(isThisMonth ? {} : { m: month }, { replace: true })
  }, [raw, month])
  const go = (m: string) => setParams(m >= thisMonth ? {} : { m })

  const start = `${month}-01`
  const end = lastDayOf(month)

  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [week, setWeek] = useState<Entry[] | null>(null)
  const [busy, setBusy] = useState(false)

  const load = () => {
    let alive = true
    setEntries(null)
    setError(null)
    food
      .range(start, end)
      .then((e) => alive && setEntries(e))
      .catch((err) => alive && setError(failText(err, t('food.err.load'), 'load month')))
    return () => {
      alive = false
    }
  }
  useEffect(load, [month])

  useEffect(() => {
    food
      .range(addDays(today, -6), today)
      .then(setWeek)
      .catch((err) => {
        console.error('food: last 7 days failed', err)
        setWeek([])
      })
  }, [])

  const sinceStart = Math.round((parseDate(today).getTime() - parseDate(start).getTime()) / 86_400_000) + 1
  const burned = useBurned(sinceStart)

  const days = useMemo(() => byDay(entries ?? []), [entries])
  const logged = Object.keys(days)
  const net = (d: string) => (days[d]?.calories ?? 0) - (burned.available ? burned.byDay[d] ?? 0 : 0)
  const avg = (k: keyof Macros) => (logged.length ? logged.reduce((s, d) => s + days[d][k], 0) / logged.length : 0)
  const onTarget = logged.filter((d) => net(d) <= goals.calories).length
  const monthBurned = burned.available
    ? Object.entries(burned.byDay)
        .filter(([d]) => d.startsWith(month))
        .reduce((s, [, v]) => s + v, 0)
    : 0

  const report = async () => {
    if (!entries) return
    setBusy(true)
    try {
      await downloadReport({ month, entries, burned, profile, goals, t })
    } catch (err) {
      fail(err, t('food.err.report'), 'build report')
    } finally {
      setBusy(false)
    }
  }

  // Monday-first grid.
  const first = parseDate(start)
  const lead = (first.getDay() + 6) % 7
  const count = parseDate(end).getDate()
  const cells: (string | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ]
  // Weekday initials from a known Monday (2024-01-01).
  const weekdays = Array.from({ length: 7 }, (_, i) => fmtDate(`2024-01-0${i + 1}`, { weekday: 'narrow' }))
  const weekdayNames = Array.from({ length: 7 }, (_, i) => fmtDate(`2024-01-0${i + 1}`, { weekday: 'long' }))

  return (
    <div className="pb-6">
      <PageHeader
        title={<span className="block truncate">{fmtDate(start, { month: 'long' })}</span>}
        kicker={fmtDate(start, { year: 'numeric' })}
        actions={
          <>
            <IconButton label={t('food.month.prev')} onClick={() => go(shiftMonth(month, -1))}>
              <ChevronLeft />
            </IconButton>
            <IconButton label={t('food.month.next')} onClick={() => go(shiftMonth(month, 1))} disabled={isThisMonth}>
              <ChevronRight />
            </IconButton>
            <IconButton label={t('food.month.report')} onClick={report} disabled={!entries || busy} className="sm:hidden">
              {busy ? <ActivityIndicator /> : <Download />}
            </IconButton>
            <Button
              variant="plain"
              size="sm"
              className="hidden sm:inline-flex"
              icon={<Download />}
              onClick={report}
              loading={busy}
              disabled={!entries}
            >
              {t('food.month.report')}
            </Button>
          </>
        }
      />

      {error ? (
        <Empty
          icon={<CloudOff />}
          title={t('food.err.loadTitle')}
          action={
            <Button variant="tinted" onClick={load}>
              {t('food.retry')}
            </Button>
          }
        >
          {error}
        </Empty>
      ) : !entries ? (
        <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card title={t('food.month.avgKcal')} icon={<Flame />} tone="move">
              <Stat value={fmtNum(avg('calories'))} unit={t('unit.kcal')} sub={t('food.month.perDay')} />
            </Card>
            <Card title={t('food.month.avgProtein')} icon={<Beef />} tone="exercise">
              <Stat value={fmtNum(avg('protein'))} unit={t('unit.g')} sub={t('food.month.perDay')} />
            </Card>
            <Card title={t('food.month.onTarget')} icon={<Target />} tone="gray">
              <Stat
                value={fmtNum(onTarget)}
                unit={t('food.month.ofDays', { count: logged.length })}
                sub={t('food.month.onTargetSub')}
              />
            </Card>
            {burned.available ? (
              <Card title={t('food.month.burned')} icon={<Activity />} tone="orange">
                <Stat value={fmtNum(monthBurned)} unit={t('unit.kcal')} sub={t('food.month.burnedSub')} />
              </Card>
            ) : (
              <Card title={t('food.month.daysLogged')} icon={<CalendarCheck />} tone="gray">
                <Stat value={fmtNum(logged.length)} unit={t('food.month.days', { count: logged.length })} />
              </Card>
            )}
          </div>

          <div className="mt-3 grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
            <section aria-label={t('food.month.calendar')}>
              <div className="rounded-xl bg-card p-3 sm:p-4">
                <div className="mb-1 flex min-h-8 items-center justify-between px-1">
                  <h2 className="text-headline">{fmtDate(start, { month: 'long', year: 'numeric' })}</h2>
                  {!isThisMonth && (
                    <Button size="sm" variant="plain" className="-mr-2" onClick={() => go(thisMonth)}>
                      {t('common.today')}
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-7" role="grid">
                  {weekdays.map((w, i) => (
                    <div key={i} className="py-1.5 text-center text-caption1 font-semibold text-label2" role="columnheader">
                      <abbr title={weekdayNames[i]} className="no-underline">
                        {w}
                      </abbr>
                    </div>
                  ))}
                  {cells.map((d, i) => {
                    if (!d) return <div key={`pad-${i}`} />
                    const future = d > today
                    const has = !!days[d]
                    const n = Math.max(0, net(d))
                    const isToday = d === today
                    return (
                      <button
                        key={d}
                        type="button"
                        disabled={future}
                        onClick={() => navigate(d === today ? '/' : `/?date=${d}`)}
                        aria-label={
                          fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' }) +
                          (has ? `, ${fmtNum(n)} ${t('unit.kcal')}` : '')
                        }
                        className="group flex min-h-[64px] flex-col items-center gap-1 rounded-lg py-1.5 transition-colors hover:bg-fill/50 disabled:pointer-events-none sm:min-h-[86px]"
                      >
                        <span
                          className={cn(
                            'num flex h-7 w-7 items-center justify-center rounded-full text-subhead',
                            isToday ? 'bg-red font-semibold text-white' : future ? 'text-label3' : 'text-label',
                          )}
                        >
                          {parseDate(d).getDate()}
                        </span>
                        {!future && <MiniRing value={has ? n : 0} goal={goals.calories} />}
                        {has && (
                          <span className="num hidden text-caption2 text-label2 sm:block">{fmtNum(n)}</span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
              <p className="mt-1.5 px-4 text-footnote text-label2">
                {burned.available ? t('food.month.legendNet') : t('food.month.legend')}
              </p>
            </section>

            <WeekCard week={week} goal={goals.calories} today={today} />
          </div>
        </>
      )}
    </div>
  )
}

/** One small calories ring for a calendar day; past 100 % it laps in a darker shade. */
function MiniRing({ value, goal }: { value: number; goal: number }) {
  const r = 14
  const c = 2 * Math.PI * r
  const p = goal > 0 ? Math.max(0, value / goal) : 0
  const lap = (frac: number, dark?: boolean) =>
    frac > 0 && (
      <circle
        cx="18"
        cy="18"
        r={r}
        fill="none"
        stroke="rgb(var(--move))"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - frac)}
        style={dark ? { filter: 'brightness(0.72)' } : undefined}
      />
    )
  return (
    <svg viewBox="0 0 36 36" className="h-7 w-7 -rotate-90 sm:h-9 sm:w-9" aria-hidden>
      <circle cx="18" cy="18" r={r} fill="none" stroke="rgb(var(--move) / 0.18)" strokeWidth="5" />
      {lap(Math.min(p, 1))}
      {lap(Math.min(Math.max(p - 1, 0), 1), true)}
    </svg>
  )
}

function WeekCard({ week, goal, today }: { week: Entry[] | null; goal: number; today: string }) {
  const { t } = useTranslation()
  const c = useChartColors()
  const ch = chartChrome(c)

  if (!week) {
    return (
      <Card title={t('food.week.title')} icon={<BarChart3 />} tone="move">
        <Spinner label="" className="py-8" />
      </Card>
    )
  }
  const totals = byDay(week)
  const list = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((d) => ({ d, m: totals[d] }))
  const logged = list.filter((x) => x.m)
  const avg = (k: keyof Macros) => (logged.length ? logged.reduce((s, x) => s + x.m[k], 0) / logged.length : 0)
  const data = list.map(({ d, m }) => ({ d, label: fmtDate(d, { weekday: 'narrow' }), kcal: Math.round(m?.calories ?? 0) }))
  const top = Math.max(goal * 1.15, ...data.map((x) => x.kcal))

  return (
    <Card title={t('food.week.title')} icon={<BarChart3 />} tone="move">
      {logged.length === 0 ? (
        <p className="py-6 text-center text-subhead text-label2">{t('food.week.empty')}</p>
      ) : (
        <>
          <Stat value={fmtNum(avg('calories'))} unit={t('unit.kcal')} sub={t('food.week.avgNote', { count: logged.length })} />
          <div className="mt-3 h-40" role="img" aria-label={t('food.week.chartLabel')}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 0, bottom: 0, left: -8 }}>
                <CartesianGrid {...ch.grid} />
                <XAxis dataKey="label" {...ch.axis} />
                <YAxis {...ch.axis} width={40} domain={[0, Math.ceil(top / 500) * 500]} tickFormatter={(v: number) => fmtNum(v)} />
                <Tooltip
                  {...ch.tooltip}
                  cursor={{ fill: c.separator, fillOpacity: 0.25 }}
                  labelFormatter={(_, p) => (p?.[0] ? fmtDate((p[0].payload as { d: string }).d, { weekday: 'long', day: 'numeric', month: 'short' }) : '')}
                  formatter={(v: number) => [`${fmtNum(v)} ${t('unit.kcal')}`, t('macro.calories')]}
                />
                <ReferenceLine y={goal} stroke={c.label3} strokeDasharray="4 4" />
                <Bar dataKey="kcal" radius={[4, 4, 0, 0]} maxBarSize={28}>
                  {data.map((x) => (
                    <Cell key={x.d} fill={x.kcal > goal ? c.red : c.move} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <dl className="hairline-t mt-3 grid grid-cols-3 gap-3 pt-3">
            {(
              [
                ['protein', t('macro.protein'), 'text-exercise'],
                ['carbs', t('macro.carbs'), 'text-stand'],
                ['fat', t('macro.fat'), 'text-indigo'],
              ] as const
            ).map(([k, label, color]) => (
              <div key={k} className="min-w-0">
                <dt className={cn('truncate text-footnote font-semibold', color)}>{label}</dt>
                <dd className="num text-headline">
                  {fmtNum(avg(k))}
                  <span className="ml-0.5 text-footnote font-normal text-label2">{t('unit.g')}</span>
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </Card>
  )
}
