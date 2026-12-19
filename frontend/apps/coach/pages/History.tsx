import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { addWeeks, startOfWeek } from 'date-fns'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Dumbbell, Flame, History as HistoryIcon, Upload } from 'lucide-react'
import { api } from '@shared/api'
import { chartChrome, useChartColors } from '@shared/chart'
import { fmtDate, fmtNum, parseDate } from '@shared/format'
import { ActivityIndicator, Button, Card, Empty, Group, IconButton, IconTile, PageHeader, Row, Sheet, Spinner, Stat } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { ActivityHistory } from '../components/ActivityHistory'
import { invalidate, paths, useActivities, useErrorText, useHistory } from '../lib/data'
import { weekStats } from '../lib/start'
import type { Workout, WorkoutLog } from '../lib/types'

// Activity files go to core's AI chat, which parses them and records the burned
// calories as a coach workout. Security: this uploads a user-chosen file. We only
// let through the three activity formats and core's 10 MB limit; core also caps the
// body size and never writes the file to disk.
const ACTIVITY_EXT = /\.(fit|gpx|tcx)$/i
const MAX_UPLOAD = 10 << 20
const WEEKS = 8

interface ChatReply {
  reply: string
  burned_calories?: number
  activity_name?: string
}

/** Sets in a log row; older rows can hold several sets of the same reps. */
const setCount = (l: WorkoutLog) => Math.max(1, l.sets || 1)

function summary(w: Workout) {
  const logs = w.logs ?? []
  let sets = 0
  let volume = 0
  const exercises = new Set<number>()
  for (const l of logs) {
    sets += setCount(l)
    volume += setCount(l) * (l.reps || 0) * (l.weight_kg || 0)
    exercises.add(l.exercise_id)
  }
  return { sets, volume, exercises: exercises.size }
}

/** Logs grouped by exercise, in the order they were first logged. */
function byExercise(logs: WorkoutLog[]) {
  const groups = new Map<number, { name: string; logs: WorkoutLog[] }>()
  for (const l of logs) {
    const g = groups.get(l.exercise_id) ?? { name: l.exercise?.name ?? `#${l.exercise_id}`, logs: [] }
    g.logs.push(l)
    groups.set(l.exercise_id, g)
  }
  return [...groups.values()]
}

/** Volume (kg) and sets per week for the last WEEKS weeks, oldest first. */
function weekly(history: Workout[]) {
  const first = addWeeks(startOfWeek(new Date(), { weekStartsOn: 1 }), -(WEEKS - 1))
  const out = Array.from({ length: WEEKS }, (_, i) => ({ start: addWeeks(first, i), volume: 0, sets: 0 }))
  for (const w of history) {
    const d = parseDate(w.date)
    const i = Math.floor((d.getTime() - first.getTime()) / (7 * 86400000))
    if (i < 0 || i >= WEEKS) continue
    const s = summary(w)
    out[i].volume += s.volume
    out[i].sets += s.sets
  }
  return out
}

export default function History() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const history = useHistory()
  const activities = useActivities()
  const hasActivities = (activities.data?.length ?? 0) > 0
  const [open, setOpen] = useState<number | null>(null)

  const months = useMemo(() => {
    const out: { key: string; label: string; workouts: Workout[] }[] = []
    for (const w of history.data ?? []) {
      const d = parseDate(w.date)
      const key = `${d.getFullYear()}-${d.getMonth()}`
      let m = out[out.length - 1]
      if (!m || m.key !== key) {
        m = { key, label: fmtDate(d, { month: 'long', year: 'numeric' }), workouts: [] }
        out.push(m)
      }
      m.workouts.push(w)
    }
    return out
  }, [history.data])

  const current = history.data?.find((w) => w.id === open) ?? null

  return (
    <>
      <PageHeader title={t('history.title')} actions={<ImportButton onDone={history.reload} />} />

      {hasActivities && <ActivityHistory activities={activities.data ?? []} />}
      {hasActivities && <h2 className="mb-3 text-title3 font-bold">{t('activity.strengthTitle')}</h2>}

      {history.loading && !history.data ? (
        <Spinner />
      ) : history.error ? (
        <Empty
          title={t('history.loadErrorTitle')}
          action={
            <Button variant="tinted" onClick={history.reload}>
              {t('library.retry')}
            </Button>
          }
        >
          {t('history.loadErrorBody')}
        </Empty>
      ) : months.length === 0 && hasActivities ? (
        <p className="mb-6 text-subhead text-label2">{t('activity.noStrength')}</p>
      ) : months.length === 0 ? (
        <Empty
          icon={<HistoryIcon />}
          title={t('history.emptyTitle')}
          action={
            <Button variant="tinted" onClick={() => navigate('/plans')}>
              {t('history.emptyAction')}
            </Button>
          }
        >
          {t('history.emptyBody')}
        </Empty>
      ) : (
        <>
          <Summary history={history.data ?? []} />
          {months.map((m) => (
            <Group key={m.key} header={m.label}>
              {m.workouts.map((w) => (
                <Entry key={w.id} workout={w} onOpen={() => setOpen(w.id)} />
              ))}
            </Group>
          ))}
        </>
      )}

      <WorkoutSheet
        workout={current}
        onClose={() => setOpen(null)}
        onDeleted={() => {
          setOpen(null)
          history.reload()
        }}
      />
    </>
  )
}

/* ------------------------------------------------------------------ summary */

function Summary({ history }: { history: Workout[] }) {
  const { t } = useTranslation()
  const c = useChartColors()
  const ch = chartChrome(c)
  const weeks = useMemo(() => weekly(history), [history])
  const week = weekStats(history)
  const burned = useMemo(() => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    return history.filter((w) => parseDate(w.date) >= monday).reduce((n, w) => n + (w.calories_burned || 0), 0)
  }, [history])
  // Bodyweight-only training has no volume; chart sets instead.
  const byVolume = weeks.some((w) => w.volume > 0)
  const key = byVolume ? 'volume' : 'sets'
  const data = weeks.map((w) => ({ label: fmtDate(w.start, { day: 'numeric', month: 'short' }), value: Math.round(w[key]) }))
  const thisWeek = data[data.length - 1]?.value ?? 0

  return (
    <div className="mb-8 grid gap-3 md:grid-cols-[3fr_2fr]">
      <Card
        title={byVolume ? t('history.weeklyVolume') : t('history.weeklySets')}
        icon={<Dumbbell />}
        tone="orange"
        meta={t('history.lastWeeks', { count: WEEKS })}
      >
        <Stat value={fmtNum(thisWeek)} unit={byVolume ? t('unit.kg') : t('history.setsUnit')} sub={t('history.thisWeek')} />
        <div className="-mx-1 mt-3 h-36">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
              <CartesianGrid {...ch.grid} />
              <XAxis dataKey="label" {...ch.axis} interval="preserveStartEnd" minTickGap={12} />
              <YAxis {...ch.axis} width={40} orientation="right" tickCount={3} tickFormatter={(n: number) => fmtNum(n)} allowDecimals={false} />
              <Tooltip
                {...ch.tooltip}
                cursor={{ fill: c.separator, fillOpacity: 0.35 }}
                formatter={(n: number) => [`${fmtNum(n)} ${byVolume ? t('unit.kg') : t('history.setsUnit')}`, '']}
                separator=""
              />
              <Bar dataKey="value" fill={c.orange} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card title={t('week.title')} icon={<Flame />} tone="orange" meta={t('week.since')}>
        <div className="grid grid-cols-2 gap-x-4 gap-y-4">
          <Stat value={week.sessions} unit={t('week.sessions', { count: week.sessions })} />
          <Stat value={week.sets} unit={t('week.sets', { count: week.sets })} />
          {burned > 0 && <Stat value={fmtNum(burned)} unit={t('unit.kcal')} sub={t('history.burned')} />}
        </div>
      </Card>
    </div>
  )
}

/* -------------------------------------------------------------------- rows */

function useWorkoutText() {
  const { t } = useTranslation()
  return (w: Workout) => {
    const s = summary(w)
    const parts: string[] = []
    if ((w.logs ?? []).length) {
      parts.push(t('history.exercises', { count: s.exercises }), t('history.sets', { count: s.sets }))
      if (s.volume > 0) parts.push(t('history.volume', { kg: fmtNum(s.volume) }))
    }
    if (w.calories_burned > 0) parts.push(`${fmtNum(w.calories_burned)} ${t('unit.kcal')}`)
    return { name: w.notes?.trim() || t('history.untitled'), line: parts.join(', ') || t('history.noSets'), ...s }
  }
}

function Entry({ workout: w, onOpen }: { workout: Workout; onOpen: () => void }) {
  const text = useWorkoutText()(w)
  const imported = (w.logs ?? []).length === 0
  return (
    <Row
      icon={
        <IconTile tone="orange" size={36}>
          {imported ? <Flame /> : <Dumbbell />}
        </IconTile>
      }
      title={text.name}
      subtitle={text.line}
      value={fmtDate(w.date, { weekday: 'short', day: 'numeric' })}
      onClick={onOpen}
      chevron
    />
  )
}

/* ------------------------------------------------------------------- detail */

function WorkoutSheet({ workout, onClose, onDeleted }: { workout: Workout | null; onClose: () => void; onDeleted: () => void }) {
  const { t } = useTranslation()
  const { toast, confirm } = useUI()
  const errorText = useErrorText()
  const describe = useWorkoutText()
  const [last, setLast] = useState<Workout | null>(workout)
  if (workout && workout !== last) setLast(workout)
  const w = workout ?? last
  const text = w ? describe(w) : null

  const remove = () =>
    w &&
    text &&
    confirm(
      t('history.deleteConfirm', { name: text.name }),
      async () => {
        try {
          await api.coach.del(`/api/workouts/${w.id}`)
          invalidate(paths.history)
          toast(t('history.deleted'), 'success')
          onDeleted()
        } catch (err) {
          toast(errorText(err), 'error')
        }
      },
      { title: t('history.deleteTitle'), confirmLabel: t('history.deleteAction') },
    )

  return (
    <Sheet open={!!workout} onClose={onClose} title={text?.name ?? ''}>
      {w && text && (
        <>
          <p className="mb-4 px-1 text-subhead text-label2">
            {fmtDate(w.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
          <div className="mb-7 grid grid-cols-3 gap-3 rounded-xl bg-card p-4">
            <Stat label={t('history.exercisesLabel')} value={text.exercises} size="sm" />
            <Stat label={t('history.setsLabel')} value={text.sets} size="sm" />
            {text.volume > 0 ? (
              <Stat label={t('history.volumeLabel')} value={fmtNum(text.volume)} unit={t('unit.kg')} size="sm" />
            ) : (
              <Stat label={t('history.burned')} value={w.calories_burned > 0 ? fmtNum(w.calories_burned) : '–'} unit={w.calories_burned > 0 ? t('unit.kcal') : undefined} size="sm" />
            )}
          </div>

          {byExercise(w.logs ?? []).map((g) => (
            <Group key={g.name} header={g.name}>
              {g.logs
                .flatMap((l) => Array.from({ length: setCount(l) }, () => l))
                .map((l, i) => (
                  <Row
                    key={i}
                    title={t('history.setN', { n: i + 1 })}
                    value={
                      l.weight_kg > 0
                        ? t('history.setWeighted', { reps: l.reps, kg: fmtNum(l.weight_kg, 2) })
                        : t('history.setReps', { count: l.reps })
                    }
                  />
                ))}
            </Group>
          ))}

          <Group>
            <Row title={t('history.deleteAction')} destructive center onClick={remove} />
          </Group>
        </>
      )}
    </Sheet>
  )
}

/* ------------------------------------------------------------------- import */

/** Hidden file input that sends a .fit/.gpx/.tcx file to core's AI coach. */
function ImportButton({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const { toast } = useUI()
  const errorText = useErrorText()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const upload = async (file: File) => {
    if (!ACTIVITY_EXT.test(file.name)) {
      toast(t('history.importType'), 'error')
      return
    }
    if (file.size > MAX_UPLOAD) {
      toast(t('history.importSize'), 'error')
      return
    }
    setBusy(true)
    try {
      const body = new FormData()
      body.append('file', file)
      body.append('message', 'Analyze this activity file and extract the activity name and estimated calories burned.')
      const res = await api.core.post<ChatReply>('/api/ai/chat', body)
      if (res.burned_calories && res.burned_calories > 0) {
        toast(
          t('history.imported', { name: res.activity_name || t('history.activity'), kcal: fmtNum(res.burned_calories) }),
          'success',
        )
      } else {
        toast(t('history.importNothing'), 'info')
      }
      invalidate(paths.history)
      onDone()
    } catch (err) {
      toast(errorText(err, 'history.importError'), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".fit,.gpx,.tcx"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) upload(f)
        }}
      />
      <IconButton label={t('history.import')} title={t('history.importHint')} onClick={() => input.current?.click()} disabled={busy}>
        {busy ? <ActivityIndicator size={20} /> : <Upload />}
      </IconButton>
    </>
  )
}
