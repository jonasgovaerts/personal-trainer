import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { cn } from '@shared/cn'
import { fmtDate, fmtNum, localDate, parseDate } from '@shared/format'
import { useSession } from '@shared/session'
import { Button, Empty, IconButton, PageHeader, Panel, Spinner, Stat } from '@shared/ui'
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
  // Weekday names from a known Monday (2024-01-01).
  const weekdays = Array.from({ length: 7 }, (_, i) => fmtDate(`2024-01-0${i + 1}`, { weekday: 'short' }))

  return (
    <div className="pb-6">
      <PageHeader
        title={fmtDate(start, { month: 'long', year: 'numeric' })}
        kicker={t('food.month.kicker')}
        actions={
          <div className="flex items-center gap-1">
            <IconButton label={t('food.month.prev')} onClick={() => go(shiftMonth(month, -1))}>
              <ChevronLeft className="h-5 w-5" />
            </IconButton>
            <IconButton label={t('food.month.next')} onClick={() => go(shiftMonth(month, 1))} disabled={isThisMonth}>
              <ChevronRight className="h-5 w-5" />
            </IconButton>
            {!isThisMonth && (
              <Button size="sm" variant="line" onClick={() => go(thisMonth)}>
                {t('food.month.current')}
              </Button>
            )}
            <Button
              variant="primary"
              className="ml-2"
              icon={<Download className="h-4 w-4" />}
              onClick={report}
              loading={busy}
              disabled={!entries}
            >
              {t('food.month.report')}
            </Button>
          </div>
        }
      />

      {error ? (
        <Empty
          title={t('food.err.loadTitle')}
          action={
            <Button variant="line" onClick={load}>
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
          <dl className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
            <div className="bg-board p-4">
              <Stat label={t('food.month.avgKcal')} value={fmtNum(avg('calories'))} unit={t('unit.kcal')} size="lg" />
            </div>
            <div className="bg-board p-4">
              <Stat label={t('food.month.avgProtein')} value={fmtNum(avg('protein'))} unit={t('unit.g')} size="lg" tone="blueline" />
            </div>
            <div className="bg-board p-4">
              <Stat
                label={t('food.month.onTarget')}
                value={fmtNum(onTarget)}
                unit={`/ ${fmtNum(logged.length)}`}
                sub={t('food.month.onTargetSub')}
                size="lg"
              />
            </div>
            <div className="bg-board p-4">
              {burned.available ? (
                <Stat label={t('food.month.burned')} value={fmtNum(monthBurned)} unit={t('unit.kcal')} size="lg" tone="blueline" />
              ) : (
                <Stat label={t('food.month.daysLogged')} value={fmtNum(logged.length)} size="lg" />
              )}
            </div>
          </dl>

          <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_340px]">
            <section aria-labelledby="cal-heading">
              <h2 id="cal-heading" className="rule-heading">
                {t('food.month.calendar')}
              </h2>
              <div className="mt-3 grid grid-cols-7 border-l border-t border-line">
                {weekdays.map((w) => (
                  <div key={w} className="border-b border-r border-line bg-ice px-1 py-1 text-center text-xs font-medium text-muted">
                    {w}
                  </div>
                ))}
                {cells.map((d, i) => {
                  if (!d) return <div key={`pad-${i}`} className="border-b border-r border-line bg-ice/50" />
                  const future = d > today
                  const has = !!days[d]
                  const n = net(d)
                  const b = burned.available ? burned.byDay[d] ?? 0 : 0
                  return (
                    <button
                      key={d}
                      type="button"
                      disabled={future}
                      onClick={() => navigate(d === today ? '/' : `/?date=${d}`)}
                      aria-label={fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}
                      className={cn(
                        'relative flex min-h-[64px] flex-col items-start border-b border-r border-line bg-board p-1 text-left transition-colors sm:min-h-[84px] sm:p-1.5',
                        future ? 'cursor-default opacity-40' : 'hover:bg-ice',
                        d === today && 'outline outline-2 -outline-offset-2 outline-ink',
                      )}
                    >
                      <span className="num text-sm font-semibold text-muted">{parseDate(d).getDate()}</span>
                      {has && (
                        <span
                          className={cn(
                            'num mt-auto text-base font-bold leading-none sm:text-xl',
                            n > goals.calories ? 'text-goal' : 'text-good',
                          )}
                        >
                          {fmtNum(Math.max(0, n))}
                        </span>
                      )}
                      {b > 0 && (
                        <span className={cn('num text-[11px] leading-tight text-blueline sm:text-xs', !has && 'mt-auto')}>
                          −{fmtNum(b)}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
                <li>
                  <span className="num font-bold text-good">{fmtNum(1850)}</span> {t('food.month.legendUnder')}
                </li>
                <li>
                  <span className="num font-bold text-goal">{fmtNum(2900)}</span> {t('food.month.legendOver')}
                </li>
                {burned.available && (
                  <li>
                    <span className="num font-bold text-blueline">−{fmtNum(450)}</span> {t('food.month.legendBurned')}
                  </li>
                )}
              </ul>
            </section>

            <aside>
              <WeekPanel week={week} goal={goals.calories} today={today} />
            </aside>
          </div>
        </>
      )}
    </div>
  )
}

function WeekPanel({ week, goal, today }: { week: Entry[] | null; goal: number; today: string }) {
  const { t } = useTranslation()
  if (!week) {
    return (
      <Panel title={t('food.week.title')}>
        <Spinner />
      </Panel>
    )
  }
  const totals = byDay(week)
  const list = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((d) => ({ d, m: totals[d] }))
  const logged = list.filter((x) => x.m)
  const avg = (k: keyof Macros) => (logged.length ? logged.reduce((s, x) => s + x.m[k], 0) / logged.length : 0)
  const top = Math.max(goal * 1.25, ...list.map((x) => x.m?.calories ?? 0))
  const goalPct = (goal / top) * 100

  return (
    <Panel title={t('food.week.title')}>
      {logged.length === 0 ? (
        <p className="text-sm text-muted">{t('food.week.empty')}</p>
      ) : (
        <>
          <div className="relative h-40" role="img" aria-label={t('food.week.chartLabel')}>
            <div className="absolute inset-x-0 border-t-2 border-dashed border-blueline" style={{ bottom: `${goalPct}%` }}>
              <span className="num absolute -top-5 right-0 text-xs text-blueline">{fmtNum(goal)}</span>
            </div>
            <div className="absolute inset-0 flex items-end gap-1.5">
              {list.map(({ d, m }) => {
                const kcal = m?.calories ?? 0
                return (
                  <div key={d} className="flex h-full flex-1 flex-col justify-end">
                    <div
                      className={cn('w-full', kcal > goal ? 'bg-goal' : 'bg-ink')}
                      style={{ height: `${(kcal / top) * 100}%` }}
                      title={`${fmtNum(kcal)} ${t('unit.kcal')}`}
                    />
                  </div>
                )
              })}
            </div>
          </div>
          <div className="mt-1 flex gap-1.5 border-t border-ink pt-1">
            {list.map(({ d }) => (
              <span key={d} className={cn('flex-1 text-center text-[11px]', d === today ? 'font-semibold text-ink' : 'text-muted')}>
                {fmtDate(d, { weekday: 'narrow' })}
              </span>
            ))}
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3">
            {(
              [
                ['calories', t('food.week.avgKcal'), t('unit.kcal')],
                ['protein', t('macro.protein'), t('unit.g')],
                ['carbs', t('macro.carbs'), t('unit.g')],
                ['fat', t('macro.fat'), t('unit.g')],
              ] as const
            ).map(([k, label, unit]) => (
              <div key={k}>
                <dt className="text-[13px] font-medium text-muted">{label}</dt>
                <dd className="num text-2xl font-bold leading-none">
                  {fmtNum(avg(k))} <span className="text-sm font-semibold text-muted">{unit}</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted">{t('food.week.avgNote', { count: logged.length })}</p>
        </>
      )}
    </Panel>
  )
}
