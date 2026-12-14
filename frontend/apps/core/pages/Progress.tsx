import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, appUrl } from '@shared/api'
import { chartChrome, useChartColors } from '@shared/chart'
import { fmtDate, fmtDuration, fmtNum, localDate, parseDate } from '@shared/format'
import { buttonClasses, Empty, PageHeader, Panel, Segmented, Select, Spinner, Stat } from '@shared/ui'
import type { HealthActivity, HealthMetric, Workout } from '../lib/types'

type Range = '7' | '30' | 'all'

const volumeOf = (w: Workout) => (w.logs ?? []).reduce((s, l) => s + (l.weight_kg || 0) * (l.reps || 0) * (l.sets || 1), 0)

export default function Progress() {
  const { t } = useTranslation()
  const [range, setRange] = useState<Range>('30')
  const [workouts, setWorkouts] = useState<Workout[] | null>(null)
  const [coachDown, setCoachDown] = useState(false)
  const [activities, setActivities] = useState<HealthActivity[]>([])
  const [hr, setHr] = useState<HealthMetric[]>([])

  useEffect(() => {
    api.coach
      .get<Workout[]>('/api/workouts/history')
      .then((d) => setWorkouts(d ?? []))
      .catch((err) => {
        console.error(err)
        setCoachDown(true)
        setWorkouts([])
      })
    api.core.get<HealthActivity[]>('/api/health/activities').then((d) => setActivities(d ?? [])).catch(console.error)
    api.core.get<HealthMetric[]>('/api/health/metrics?name=heart%20rate').then((d) => setHr(d ?? [])).catch(console.error)
  }, [])

  const days = range === 'all' ? null : Number(range)
  const since = days ? Date.now() - days * 86400_000 : 0
  const inRange = (workouts ?? []).filter((w) => parseDate(w.date).getTime() >= since)

  return (
    <>
      <PageHeader
        title={t('progress.title')}
        actions={
          <Segmented
            value={range}
            onChange={setRange}
            options={[
              { value: '7', label: t('progress.range.7') },
              { value: '30', label: t('progress.range.30') },
              { value: 'all', label: t('progress.range.all') },
            ]}
          />
        }
      />

      {workouts === null ? (
        <Spinner />
      ) : coachDown ? (
        <Empty title={t('progress.coachDownTitle')}>{t('progress.coachDown')}</Empty>
      ) : workouts.length === 0 ? (
        <Empty
          title={t('progress.emptyTitle')}
          action={
            <a href={appUrl('coach', '/')} className={buttonClasses('primary', 'sm')}>
              {t('today.startSession')}
            </a>
          }
        >
          {t('progress.empty')}
        </Empty>
      ) : (
        <Training workouts={inRange} all={workouts} days={days} />
      )}

      <Health activities={activities.filter((a) => new Date(a.start).getTime() >= since)} hr={hr.filter((m) => parseDate(m.date).getTime() >= since)} />
    </>
  )
}

function Training({ workouts, all, days }: { workouts: Workout[]; all: Workout[]; days: number | null }) {
  const { t } = useTranslation()
  const c = useChartColors()
  const chrome = chartChrome(c)

  const total = workouts.reduce((s, w) => s + volumeOf(w), 0)
  const last = workouts[0] ? volumeOf(workouts[0]) : 0
  const prev = workouts[1] ? volumeOf(workouts[1]) : 0
  const trend = prev > 0 ? Math.round(((last - prev) / prev) * 100) : null

  // Daily buckets, at most 30 bars.
  const volumeData = useMemo(() => {
    const n = Math.min(days ?? 30, 30)
    const byDay = new Map<string, number>()
    for (const w of workouts) byDay.set(w.date.slice(0, 10), (byDay.get(w.date.slice(0, 10)) ?? 0) + volumeOf(w))
    return Array.from({ length: n }, (_, i) => {
      const d = new Date()
      d.setDate(d.getDate() - (n - 1 - i))
      const key = localDate(d)
      return { day: fmtDate(d, n <= 7 ? { weekday: 'short' } : { day: 'numeric', month: 'numeric' }), volume: Math.round(byDay.get(key) ?? 0) }
    })
  }, [workouts, days])

  const frequency = useMemo(() => {
    const counts = new Map<string, number>()
    for (const w of workouts) for (const l of w.logs ?? []) if (l.exercise) counts.set(l.exercise.name, (counts.get(l.exercise.name) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
  }, [workouts])

  const bests = useMemo(() => {
    const prs = new Map<string, { weight: number; reps: number; date: string }>()
    for (const w of workouts)
      for (const l of w.logs ?? []) {
        if (!l.exercise || !(l.weight_kg > 0)) continue
        const cur = prs.get(l.exercise.name)
        if (!cur || l.weight_kg > cur.weight) prs.set(l.exercise.name, { weight: l.weight_kg, reps: l.reps, date: w.date })
      }
    return [...prs.entries()].sort((a, b) => b[1].weight - a[1].weight)
  }, [workouts])

  const names = useMemo(
    () => [...new Set(all.flatMap((w) => (w.logs ?? []).filter((l) => l.weight_kg > 0).map((l) => l.exercise?.name).filter(Boolean) as string[]))].sort(),
    [all],
  )
  const [exercise, setExercise] = useState('')
  const chosen = exercise || names[0] || ''
  const progression = useMemo(() => {
    return [...all]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((w) => {
        let top = 0
        let e1rm = 0
        for (const l of w.logs ?? []) {
          if (l.exercise?.name !== chosen) continue
          top = Math.max(top, l.weight_kg || 0)
          e1rm = Math.max(e1rm, (l.weight_kg || 0) * (1 + (l.reps || 0) / 30)) // Epley
        }
        return { date: fmtDate(w.date), top: Math.round(top * 10) / 10, e1rm: Math.round(e1rm * 10) / 10 }
      })
      .filter((p) => p.top > 0)
  }, [all, chosen])

  const [showAll, setShowAll] = useState(false)
  const maxFreq = frequency[0]?.[1] ?? 1

  return (
    <>
      <section className="mb-6 grid grid-cols-2 border-2 border-ink bg-board lg:grid-cols-4">
        <div className="border-b border-r border-line p-4 lg:border-b-0">
          <Stat label={t('progress.sessions')} value={workouts.length} />
        </div>
        <div className="border-b border-line p-4 lg:border-b-0 lg:border-r">
          <Stat label={t('progress.volume')} value={fmtNum(total / 1000, 1)} unit="t" />
        </div>
        <div className="border-r border-line p-4">
          <Stat label={t('progress.perSession')} value={workouts.length ? fmtNum(total / workouts.length) : '–'} unit="kg" />
        </div>
        <div className="p-4">
          <Stat
            label={t('progress.lastVsPrev')}
            value={trend === null ? '–' : `${trend > 0 ? '+' : trend < 0 ? '−' : ''}${Math.abs(trend)}`}
            unit={trend === null ? undefined : '%'}
            tone={trend !== null && trend < 0 ? 'goal' : 'ink'}
          />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title={t('progress.volumeChart')}>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={volumeData} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}>
                <CartesianGrid {...chrome.grid} />
                <XAxis dataKey="day" {...chrome.axis} interval="preserveStartEnd" />
                <YAxis {...chrome.axis} />
                <Tooltip {...chrome.tooltip} cursor={{ fill: c.line, opacity: 0.4 }} formatter={(v: number) => [`${fmtNum(v)} kg`, t('progress.volume')]} />
                <Bar dataKey="volume" fill={c.ink} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title={t('progress.mostTrained')}>
          {frequency.length === 0 ? (
            <p className="text-sm text-muted">{t('progress.noSets')}</p>
          ) : (
            <ol className="space-y-3">
              {frequency.map(([name, count], i) => (
                <li key={name}>
                  <div className="flex items-baseline justify-between gap-2 text-[15px]">
                    <span className="min-w-0 truncate">
                      <span className="num mr-2 text-muted">{i + 1}</span>
                      {name}
                    </span>
                    <span className="num font-semibold">{count}</span>
                  </div>
                  <div className="mt-1 h-1 bg-line">
                    <div className="h-full bg-blueline" style={{ width: `${(count / maxFreq) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel
          className="lg:col-span-2"
          title={t('progress.exercise')}
          action={
            names.length > 0 && (
              <Select value={chosen} onChange={(e) => setExercise(e.target.value)} className="h-9 w-48 text-sm">
                {names.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </Select>
            )
          }
        >
          {progression.length < 2 ? (
            <p className="py-10 text-sm text-muted">{t('progress.exerciseEmpty')}</p>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={progression} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid {...chrome.grid} />
                  <XAxis dataKey="date" {...chrome.axis} />
                  <YAxis {...chrome.axis} domain={['dataMin - 5', 'dataMax + 5']} />
                  <Tooltip {...chrome.tooltip} />
                  <Legend wrapperStyle={{ fontSize: 13, color: c.muted }} />
                  <Line type="linear" dataKey="top" name={t('progress.topSet')} stroke={c.ink} strokeWidth={2} dot={{ r: 3, fill: c.ink }} isAnimationActive={false} />
                  <Line type="linear" dataKey="e1rm" name={t('progress.e1rm')} stroke={c.blueline} strokeWidth={2} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel title={t('progress.bests')} bodyClassName="p-0">
          {bests.length === 0 ? (
            <p className="p-4 text-sm text-muted">{t('progress.noSets')}</p>
          ) : (
            <>
              <table className="w-full text-[15px]">
                <tbody className="divide-y divide-line">
                  {(showAll ? bests : bests.slice(0, 6)).map(([name, pr]) => (
                    <tr key={name}>
                      <td className="px-4 py-2.5">
                        <span className="block truncate">{name}</span>
                        <span className="text-xs text-muted">{fmtDate(pr.date, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                      </td>
                      <td className="num whitespace-nowrap px-4 py-2.5 text-right text-xl font-bold">
                        {fmtNum(pr.weight, 1)}
                        <span className="text-xs font-semibold text-muted"> kg × {pr.reps}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {bests.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAll((s) => !s)}
                  className="w-full border-t border-line px-4 py-2.5 text-left text-sm font-medium text-blueline hover:underline"
                >
                  {showAll ? t('progress.showLess') : t('progress.showAll', { count: bests.length })}
                </button>
              )}
            </>
          )}
        </Panel>
      </div>
    </>
  )
}

function Health({ activities, hr }: { activities: HealthActivity[]; hr: HealthMetric[] }) {
  const { t } = useTranslation()
  const c = useChartColors()
  const chrome = chartChrome(c)
  if (activities.length === 0 && hr.length === 0) return null

  const hrData = hr.map((m) => ({ date: fmtDate(m.date), avg: Math.round(m.avg || m.qty), max: Math.round(m.max) }))

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <Panel title={t('progress.heartRate')}>
        {hrData.length < 2 ? (
          <p className="py-10 text-sm text-muted">{t('progress.hrEmpty')}</p>
        ) : (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={hrData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid {...chrome.grid} />
                <XAxis dataKey="date" {...chrome.axis} />
                <YAxis {...chrome.axis} />
                <Tooltip {...chrome.tooltip} />
                <Legend wrapperStyle={{ fontSize: 13 }} />
                <Line type="linear" dataKey="avg" name={t('progress.hrAvg')} stroke={c.ink} strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line type="linear" dataKey="max" name={t('progress.hrMax')} stroke={c.goal} strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Panel>
      <Panel title={t('progress.activities')} bodyClassName="p-0">
        {activities.length === 0 ? (
          <p className="p-4 text-sm text-muted">{t('progress.activitiesEmpty')}</p>
        ) : (
          <ul className="scroll-thin max-h-[300px] divide-y divide-line overflow-y-auto">
            {activities.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate text-[15px]">{a.name}</span>
                  <span className="text-xs text-muted">{fmtDate(a.start, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                </span>
                <span className="num flex shrink-0 gap-4 text-right text-sm">
                  <span>{fmtDuration(a.duration_sec)}</span>
                  <span className="w-16 font-semibold">{fmtNum(a.active_energy_kcal)} kcal</span>
                  {a.avg_heart_rate > 0 && <span className="hidden w-14 text-muted sm:inline">{a.avg_heart_rate} bpm</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
