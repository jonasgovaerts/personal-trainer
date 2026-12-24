// Apple Health workouts (runs, rides, skating, ...) on the History page: weekly
// distance per sport and the list of workouts by month. Data comes from core's
// Health Auto Export import, read by coach (GET /api/activities).
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { addWeeks, startOfWeek } from 'date-fns'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Activity as RunIcon, Bike, Dumbbell, Footprints, Trophy, Waves, Watch } from 'lucide-react'
import { chartChrome, useChartColors } from '@shared/chart'
import { fmtDate, fmtDuration, fmtNum } from '@shared/format'
import { Button, Card, Group, IconTile, Row, Stat } from '@shared/ui'
import { fmtPace } from '../lib/data'
import type { Activity } from '../lib/types'

const WEEKS = 12
const PAGE = 40

const KIND_TONE = { running: 'green', cycling: 'indigo', swimming: 'teal', walking: 'yellow', strength: 'orange', hockey: 'purple', other: 'gray' } as const
const KIND_ICON = { running: RunIcon, cycling: Bike, swimming: Waves, walking: Footprints, strength: Dumbbell, hockey: Trophy, other: Watch } as const

/** Running and cycling km per week for the last WEEKS weeks, oldest first. */
function weeklyKM(acts: Activity[]) {
  const first = addWeeks(startOfWeek(new Date(), { weekStartsOn: 1 }), -(WEEKS - 1))
  const out = Array.from({ length: WEEKS }, (_, i) => ({ start: addWeeks(first, i), running: 0, cycling: 0, other: 0 }))
  for (const a of acts) {
    const i = Math.floor((new Date(a.start).getTime() - first.getTime()) / (7 * 86400000))
    if (i < 0 || i >= WEEKS) continue
    if (a.kind === 'running') out[i].running += a.distance_km
    else if (a.kind === 'cycling') out[i].cycling += a.distance_km
    else out[i].other += 1
  }
  return out
}

export function ActivityHistory({ activities }: { activities: Activity[] }) {
  const { t } = useTranslation()
  const c = useChartColors()
  const ch = chartChrome(c)
  const [shown, setShown] = useState(PAGE)

  const weeks = useMemo(() => weeklyKM(activities), [activities])
  const data = weeks.map((w) => ({
    label: fmtDate(w.start, { day: 'numeric', month: 'short' }),
    running: Math.round(w.running * 10) / 10,
    cycling: Math.round(w.cycling * 10) / 10,
  }))
  const thisWeek = weeks[weeks.length - 1]

  const months = useMemo(() => {
    const out: { key: string; label: string; items: Activity[] }[] = []
    for (const a of activities.slice(0, shown)) {
      const d = new Date(a.start)
      const key = `${d.getFullYear()}-${d.getMonth()}`
      let m = out[out.length - 1]
      if (!m || m.key !== key) {
        m = { key, label: fmtDate(d, { month: 'long', year: 'numeric' }), items: [] }
        out.push(m)
      }
      m.items.push(a)
    }
    return out
  }, [activities, shown])

  const detail = (a: Activity) => {
    const parts = [fmtDate(a.start, { weekday: 'short', day: 'numeric' }), fmtDuration(a.duration_sec)]
    if (a.distance_km > 0) parts.push(t('planWeek.km', { km: fmtNum(a.distance_km, 1) }))
    if (a.pace_sec_km) parts.push(t('activity.pace', { pace: fmtPace(a.pace_sec_km) }))
    if (a.speed_kmh) parts.push(t('activity.speed', { speed: fmtNum(a.speed_kmh, 1) }))
    if (a.avg_hr > 0) parts.push(t('activity.hr', { hr: a.avg_hr }))
    return parts.join(' · ')
  }

  return (
    <section className="mb-8">
      <div className="mb-6 grid gap-3 md:grid-cols-[3fr_2fr]">
        <Card title={t('activity.weeklyDistance')} icon={<RunIcon />} tone="green" meta={t('history.lastWeeks', { count: WEEKS })}>
          <div className="flex gap-6">
            <Stat value={fmtNum(thisWeek.running, 1)} unit={t('planWeek.distanceUnit')} sub={t('planWeek.sport.running')} />
            <Stat value={fmtNum(thisWeek.cycling, 1)} unit={t('planWeek.distanceUnit')} sub={t('planWeek.sport.cycling')} />
          </div>
          <div className="-mx-1 mt-3 h-36">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                <CartesianGrid {...ch.grid} />
                <XAxis dataKey="label" {...ch.axis} interval="preserveStartEnd" minTickGap={12} />
                <YAxis {...ch.axis} width={40} orientation="right" tickCount={3} allowDecimals={false} />
                <Tooltip
                  {...ch.tooltip}
                  cursor={{ fill: c.separator, fillOpacity: 0.35 }}
                  formatter={(n: number, name: string) => [`${fmtNum(n, 1)} km`, t(`planWeek.sport.${name}`)]}
                />
                <Bar dataKey="running" stackId="km" fill={c.green} maxBarSize={28} />
                <Bar dataKey="cycling" stackId="km" fill={c.indigo} radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={t('activity.thisWeek')} icon={<Watch />} tone="orange" meta={t('week.since')}>
          <div className="grid grid-cols-2 gap-x-4 gap-y-4">
            <Stat value={activities.filter((a) => new Date(a.start) >= thisWeek.start).length} unit={t('activity.workouts')} />
            <Stat
              value={fmtNum(activities.filter((a) => new Date(a.start) >= thisWeek.start).reduce((n, a) => n + a.kcal, 0))}
              unit={t('unit.kcal')}
              sub={t('history.burned')}
            />
          </div>
          <p className="mt-4 text-footnote text-label2">{t('activity.source')}</p>
        </Card>
      </div>

      {months.map((m) => (
        <Group key={m.key} header={m.label}>
          {m.items.map((a) => {
            const I = KIND_ICON[a.kind] ?? Watch
            return (
              <Row
                key={a.id}
                icon={
                  <IconTile tone={KIND_TONE[a.kind] ?? 'gray'} size={36}>
                    <I />
                  </IconTile>
                }
                title={a.name}
                subtitle={<span className="num">{detail(a)}</span>}
                value={a.kcal > 0 ? <span className="num">{t('activity.kcal', { kcal: fmtNum(a.kcal) })}</span> : undefined}
              />
            )
          })}
        </Group>
      ))}
      {activities.length > shown && (
        <Button variant="tinted" block onClick={() => setShown((n) => n + PAGE)}>
          {t('activity.more', { count: activities.length - shown })}
        </Button>
      )}
    </section>
  )
}
