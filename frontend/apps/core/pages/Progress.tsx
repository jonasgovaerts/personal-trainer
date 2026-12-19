import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BarChart3, ChevronsUpDown, Dumbbell, HeartPulse, Repeat, Trophy, TrendingUp, Watch, Weight } from 'lucide-react'
import { api, appUrl } from '@shared/api'
import { chartChrome, useChartColors } from '@shared/chart'
import { fmtDate, fmtDuration, fmtNum, localDate, parseDate } from '@shared/format'
import { buttonClasses, Card, Empty, PageHeader, SectionTitle, Segmented, Spinner, Stat } from '@shared/ui'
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
      <PageHeader title={t('progress.title')} />

      <Segmented
        className="mb-6 flex w-full sm:max-w-sm"
        label={t('progress.rangeLabel')}
        value={range}
        onChange={setRange}
        options={[
          { value: '7', label: t('progress.range.7') },
          { value: '30', label: t('progress.range.30') },
          { value: 'all', label: t('progress.range.all') },
        ]}
      />

      {workouts === null ? (
        <Spinner />
      ) : coachDown ? (
        <Card>
          <Empty icon={<Dumbbell />} title={t('progress.coachDownTitle')}>
            {t('progress.coachDown')}
          </Empty>
        </Card>
      ) : workouts.length === 0 ? (
        <Card>
          <Empty
            icon={<Dumbbell />}
            title={t('progress.emptyTitle')}
            action={
              <a href={appUrl('coach', '/plans')} className={buttonClasses('tinted', 'sm')}>
                {t('progress.startWorkout')}
              </a>
            }
          >
            {t('progress.empty')}
          </Empty>
        </Card>
      ) : (
        <Training workouts={inRange} all={workouts} days={days} />
      )}

      <Health
        activities={activities.filter((a) => new Date(a.start).getTime() >= since)}
        hr={hr.filter((m) => parseDate(m.date).getTime() >= since)}
      />
    </>
  )
}

/** Small key above a chart: a coloured dot and a name per series. */
function ChartKey({ items }: { items: { color: string; label: string; faded?: boolean }[] }) {
  return (
    <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5 text-footnote text-label2">
          <span className="h-2 w-2 rounded-full" style={{ background: i.color, opacity: i.faded ? 0.45 : 1 }} aria-hidden />
          {i.label}
        </span>
      ))}
    </div>
  )
}

function Training({ workouts, all, days }: { workouts: Workout[]; all: Workout[]; days: number | null }) {
  const { t } = useTranslation()
  const c = useChartColors()
  const ch = chartChrome(c)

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
  const trendText = trend === null ? '–' : `${trend > 0 ? '+' : trend < 0 ? '−' : ''}${Math.abs(trend)}`

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card title={t('progress.sessions')} icon={<Dumbbell />} tone="orange">
          <Stat value={workouts.length} />
        </Card>
        <Card title={t('progress.volume')} icon={<Weight />} tone="orange">
          <Stat value={fmtNum(total / 1000, 1)} unit="t" />
        </Card>
        <Card title={t('progress.perSession')} icon={<BarChart3 />} tone="orange">
          <Stat value={workouts.length ? fmtNum(total / workouts.length) : '–'} unit="kg" />
        </Card>
        <Card title={t('progress.lastVsPrev')} icon={<TrendingUp />} tone="orange">
          <Stat value={trendText} unit={trend === null ? undefined : '%'} tone={trend !== null && trend < 0 ? 'red' : undefined} />
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={t('progress.volumeChart')} icon={<BarChart3 />} tone="orange" meta={t('unit.kg')}>
          <div className="-ml-2 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={volumeData} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
                <CartesianGrid {...ch.grid} />
                <XAxis dataKey="day" {...ch.axis} interval="preserveStartEnd" minTickGap={16} />
                <YAxis {...ch.axis} width={44} />
                <Tooltip {...ch.tooltip} cursor={{ fill: c.separator, opacity: 0.35 }} formatter={(v: number) => [`${fmtNum(v)} kg`, t('progress.volume')]} />
                <Bar dataKey="volume" fill={c.orange} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title={t('progress.mostTrained')} icon={<Repeat />} tone="orange">
          {frequency.length === 0 ? (
            <p className="py-6 text-subhead text-label2">{t('progress.noSets')}</p>
          ) : (
            <ol className="space-y-3">
              {frequency.map(([name, count]) => (
                <li key={name}>
                  <div className="mb-1 flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-subhead">{name}</span>
                    <span className="num shrink-0 text-subhead text-label2">{t('progress.times', { count })}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-fill">
                    <div className="h-full rounded-full bg-orange" style={{ width: `${(count / maxFreq) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          title={t('progress.exercise')}
          icon={<TrendingUp />}
          tone="orange"
          action={names.length > 0 && <PlainPicker label={t('progress.chooseExercise')} value={chosen} onChange={setExercise} options={names} />}
        >
          {progression.length < 2 ? (
            <p className="py-14 text-center text-subhead text-label2">{t('progress.exerciseEmpty')}</p>
          ) : (
            <>
              <ChartKey
                items={[
                  { color: c.orange, label: t('progress.topSet') },
                  { color: c.orange, label: t('progress.e1rm'), faded: true },
                ]}
              />
              <div className="-ml-2 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={progression} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid {...ch.grid} />
                    <XAxis dataKey="date" {...ch.axis} minTickGap={24} />
                    <YAxis {...ch.axis} width={44} domain={['dataMin - 5', 'dataMax + 5']} />
                    <Tooltip {...ch.tooltip} />
                    <Line type="monotone" dataKey="e1rm" name={t('progress.e1rm')} stroke={c.orange} strokeOpacity={0.45} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
                    <Line type="monotone" dataKey="top" name={t('progress.topSet')} stroke={c.orange} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </Card>

        <Card title={t('progress.bests')} icon={<Trophy />} tone="orange">
          {bests.length === 0 ? (
            <p className="py-6 text-subhead text-label2">{t('progress.noSets')}</p>
          ) : (
            <>
              <ul className="-mb-1">
                {(showAll ? bests : bests.slice(0, 6)).map(([name, pr]) => (
                  <li key={name} className="hairline-b flex items-center justify-between gap-3 py-2 last:shadow-none">
                    <span className="min-w-0">
                      <span className="block truncate text-body">{name}</span>
                      <span className="block text-footnote text-label2">{fmtDate(pr.date, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                    </span>
                    <span className="num shrink-0 text-right text-subhead text-label2">
                      <span className="text-title3 font-semibold text-label">{fmtNum(pr.weight, 1)}</span> kg × {pr.reps}
                    </span>
                  </li>
                ))}
              </ul>
              {bests.length > 6 && (
                <button type="button" onClick={() => setShowAll((s) => !s)} className="mt-2 text-subhead text-tint hover:opacity-70">
                  {showAll ? t('progress.showLess') : t('progress.showAll', { count: bests.length })}
                </button>
              )}
            </>
          )}
        </Card>
      </div>
    </>
  )
}

/** iOS pull-down button: tinted text with up/down chevrons over a native select. */
function PlainPicker({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <label className="relative -mr-2 flex min-w-0 max-w-[55%] items-center">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-full cursor-pointer appearance-none truncate rounded-full bg-transparent pl-3 pr-7 text-subhead text-tint hover:bg-tint/10 focus:outline-none"
      >
        {options.map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
      <ChevronsUpDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-tint" aria-hidden />
    </label>
  )
}

function Health({ activities, hr }: { activities: HealthActivity[]; hr: HealthMetric[] }) {
  const { t } = useTranslation()
  const c = useChartColors()
  const ch = chartChrome(c)
  if (activities.length === 0 && hr.length === 0) return null

  const hrData = hr.map((m) => ({ date: fmtDate(m.date), avg: Math.round(m.avg || m.qty), max: Math.round(m.max) }))

  return (
    <>
      <SectionTitle>{t('progress.health')}</SectionTitle>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title={t('progress.heartRate')} icon={<HeartPulse />} tone="red" meta={t('progress.bpm')}>
          {hrData.length < 2 ? (
            <p className="py-14 text-center text-subhead text-label2">{t('progress.hrEmpty')}</p>
          ) : (
            <>
              <ChartKey
                items={[
                  { color: c.red, label: t('progress.hrAvg') },
                  { color: c.red, label: t('progress.hrMax'), faded: true },
                ]}
              />
              <div className="-ml-2 h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={hrData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid {...ch.grid} />
                    <XAxis dataKey="date" {...ch.axis} minTickGap={24} />
                    <YAxis {...ch.axis} width={40} />
                    <Tooltip {...ch.tooltip} />
                    <Line type="monotone" dataKey="max" name={t('progress.hrMax')} stroke={c.red} strokeOpacity={0.45} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
                    <Line type="monotone" dataKey="avg" name={t('progress.hrAvg')} stroke={c.red} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </Card>

        <Card title={t('progress.activities')} icon={<Watch />} tone="orange" meta={activities.length > 0 ? activities.length : undefined}>
          {activities.length === 0 ? (
            <p className="py-6 text-subhead text-label2">{t('progress.activitiesEmpty')}</p>
          ) : (
            <ul className="scroll-thin -mb-1 max-h-[300px] overflow-y-auto">
              {activities.map((a) => (
                <li key={a.id} className="hairline-b flex items-center justify-between gap-3 py-2 last:shadow-none">
                  <span className="min-w-0">
                    <span className="block truncate text-body">{a.name}</span>
                    <span className="num block text-footnote text-label2">
                      {fmtDate(a.start, { weekday: 'short', day: 'numeric', month: 'short' })}, {fmtDuration(a.duration_sec)}
                      {a.avg_heart_rate > 0 && `, ${a.avg_heart_rate} ${t('progress.bpm')}`}
                    </span>
                  </span>
                  <span className="num shrink-0 text-subhead text-label2">
                    {fmtNum(a.active_energy_kcal)} {t('unit.kcal')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  )
}

