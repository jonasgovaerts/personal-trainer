// The training plan: this week's planned sessions, one row per day, with a
// sheet to create, edit, complete and delete a session (internal/coach/plan.go).
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { addDays, startOfWeek } from 'date-fns'
import { Activity, Bike, Check, ChevronLeft, ChevronRight, Coffee, Dumbbell, Medal, Pencil, Plus, Shuffle, Trophy, X } from 'lucide-react'
import { api } from '@shared/api'
import { cn } from '@shared/cn'
import { fmtDate, fmtNum, localDate, parseDate } from '@shared/format'
import { Badge, Button, FieldRow, Group, IconTile, IconButton, Row, Segmented, Sheet, Spinner } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { invalidate, paths, useErrorText, usePlan, useRoutines, useTrainingSummary, type Loaded } from '../lib/data'
import { runSteps } from '../lib/run'
import { canChooseAgain, chosen, type Choice } from '../lib/season'
import { parseReps } from '../lib/session'
import { useStartSession } from '../lib/start'
import type { Exercise, PlanIntensity, PlanSport, PlannedSession, Routine } from '../lib/types'

const SPORTS: PlanSport[] = ['running', 'cycling', 'strength', 'hockey', 'mobility', 'choice', 'rest']
// multisport sessions come from event plans; when editing one, its sport is kept
// as an extra option so it does not silently change.
const INTENSITIES: PlanIntensity[] = ['', 'easy', 'moderate', 'hard', 'race']

/** One colour per sport (grey for rest). */
const SPORT_TONE = { running: 'green', cycling: 'indigo', multisport: 'purple', strength: 'orange', mobility: 'teal', hockey: 'purple', choice: 'gray', rest: 'gray' } as const
const SPORT_ICON = { running: Activity, cycling: Bike, multisport: Medal, strength: Dumbbell, mobility: Coffee, hockey: Trophy, choice: Shuffle, rest: X } as const

function SportIcon({ sport }: { sport: PlanSport }) {
  const I = SPORT_ICON[sport] ?? Activity
  return <I />
}

interface Draft {
  sport: PlanSport
  date: string
  title: string
  duration: string
  distance: string
  intensity: PlanIntensity
  routineId: string
}

const num = (s: string) => {
  const n = parseFloat(s.replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : 0
}

function draftOf(s: PlannedSession | null, date: string): Draft {
  return {
    sport: s?.sport ?? 'running',
    date: s ? s.date.slice(0, 10) : date,
    title: s?.title ?? '',
    duration: s && s.duration_min > 0 ? String(s.duration_min) : '',
    distance: s && s.distance_km > 0 ? String(s.distance_km) : '',
    intensity: (s?.intensity as PlanIntensity) ?? '',
    routineId: s?.routine_id ? String(s.routine_id) : '',
  }
}

/** The week's planned sessions from the API, keyed by YYYY-MM-DD. */
export function useWeekSessions(monday: string) {
  const sunday = localDate(addDays(parseDate(monday), 6))
  const plan = usePlan(monday, sunday)
  const byDay = useMemo(() => {
    const m = new Map<string, PlannedSession[]>()
    for (let i = 0; i < 7; i++) m.set(localDate(addDays(parseDate(monday), i)), [])
    for (const s of plan.data ?? []) {
      const key = s.date.slice(0, 10)
      if (m.has(key)) m.get(key)!.push(s)
    }
    for (const list of m.values()) list.sort((a, b) => a.id - b.id)
    return m
  }, [plan.data, monday])
  return { byDay, ...plan }
}

function refreshPlan() {
  invalidate('/api/plan')
}

/** One day of the week: its sessions or an add row. */
function DayRow({
  day,
  sessions,
  routines,
  onEdit,
  onAdd,
  onToggle,
  onChoose,
}: {
  day: string
  sessions: PlannedSession[]
  routines: Loaded<Routine[]>
  onEdit: (s: PlannedSession) => void
  onAdd: (date: string) => void
  onToggle: (s: PlannedSession, completed: boolean) => void
  onChoose: (s: PlannedSession, c: Choice) => void
}) {
  const { t } = useTranslation()
  const routineName = (id: number) => routines.data?.find((r) => r.id === id)?.name
  const line = (s: PlannedSession) => {
    const parts: string[] = []
    if (s.duration_min > 0) parts.push(t('planWeek.min', { min: fmtNum(s.duration_min) }))
    if (s.distance_km > 0) parts.push(t('planWeek.km', { km: fmtNum(s.distance_km, 1) }))
    if (s.intensity) parts.push(t(`planWeek.intensity.${s.intensity}`))
    if (runSteps(s.run, t)) parts.push(runSteps(s.run, t))
    if (s.routine_id) parts.push(t('planWeek.routine', { name: routineName(s.routine_id) ?? '–' }))
    return parts.join(', ')
  }
  const allDone = sessions.length > 0 && sessions.every((s) => s.completed)
  const showAdd = sessions.length === 0 || !allDone

  return (
    <Group key={day} footer={showAdd ? undefined : undefined}>
      {sessions.map((s) => (
        <Row
          key={s.id}
          className={cn(s.completed && 'opacity-50')}
          icon={
            <IconTile tone={s.completed ? 'green' : (SPORT_TONE[s.sport] ?? 'gray')} size={36}>
              {s.completed ? <Check /> : <SportIcon sport={s.sport} />}
            </IconTile>
          }
          title={s.title || t(`planWeek.sport.${s.sport}`)}
          subtitle={line(s)}
          accessory={
            s.sport === 'choice' ? (
              <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                {(['game', 'run', 'rest'] as const).map((c) => (
                  <Button key={c} size="sm" variant={c === 'game' ? 'filled' : 'gray'} onClick={() => onChoose(s, c)}>
                    {t(`season.choose.${c}`)}
                  </Button>
                ))}
              </span>
            ) : (
            <span className="flex shrink-0 items-center gap-2">
              {canChooseAgain(s) && (
                <IconButton label={t('season.chooseAgain')} tone="secondary" onClick={() => onChoose(s, 'undecided')}>
                  <Shuffle />
                </IconButton>
              )}
              <Badge tone={s.completed ? 'green' : 'gray'}>{s.completed ? t('planWeek.done') : t('planWeek.planned')}</Badge>
              <IconButton label={t(`planWeek.${s.completed ? 'markPlanned' : 'markDone'}`)} tone="secondary" onClick={() => onToggle(s, !s.completed)}>
                <Check />
              </IconButton>
              <IconButton label={t('planWeek.editTitle')} onClick={() => onEdit(s)}>
                <Pencil />
              </IconButton>
            </span>
            )
          }
        />
      ))}
      {showAdd && (
        <Row
          icon={
            <IconTile tone="tint" size={36}>
              <Plus />
            </IconTile>
          }
          title={t('planWeek.addOn')}
          onClick={() => onAdd(day)}
          chevron
        />
      )}
    </Group>
  )
}

/** Create or edit one planned session. `edit` = existing session, `date` = day to add on. */
function SessionSheet({
  session,
  date,
  routines,
  onClose,
  onSaved,
}: {
  session: PlannedSession | null
  date: string
  routines: Loaded<Routine[]>
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const { toast, confirm } = useUI()
  const errorText = useErrorText()
  const start = useStartSession()
  const [draft, setDraft] = useState<Draft>(() => draftOf(session, date))
  const [busy, setBusy] = useState(false)
  // Keep the last draft while the sheet animates out.
  const [last, setLast] = useState<Draft>(draft)
  if (draft !== last) setLast(draft)
  const d = draft
  const open = !!session || !!date

  const sportRow = (
    <Group>
      <Row title={t('planWeek.sport')} accessory={
        <Segmented
          size="sm"
          label={t('planWeek.sport')}
          value={d.sport}
          onChange={(v) => setDraft({ ...d, sport: v })}
          options={(d.sport === 'multisport' ? [...SPORTS, d.sport] : SPORTS).map((s) => ({ value: s, label: t(`planWeek.sport.${s}`) }))}
        />
      } />
    </Group>
  )

  const distance = d.sport === 'running' || d.sport === 'cycling'
  const showIntensity = d.sport === 'running' || d.sport === 'cycling'
  const showRoutine = d.sport === 'strength' || d.sport === 'mobility'

  const routineOptions = (routines.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))

  const payload = () => ({
    date: d.date,
    sport: d.sport,
    title: d.title,
    duration_min: num(d.duration),
    distance_km: distance ? num(d.distance) : 0,
    intensity: d.intensity,
    notes: '',
    routine_id: showRoutine && d.routineId ? Number(d.routineId) : null,
  })

  const save = async () => {
    setBusy(true)
    try {
      if (session) {
        await api.coach.put(paths.planSession(session.id), payload())
      } else {
        await api.coach.post('/api/plan', payload())
      }
      toast(t('planWeek.saved'), 'success')
      refreshPlan()
      onSaved()
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const startSession = () => {
    if (!session) return
    const routine = routines.data?.find((r) => r.id === (session.routine_id ?? -1))
    if (!routine) {
      toast(t('planWeek.startNoRoutine'), 'info')
      return
    }
    const entries = routine.exercises
      .filter((x) => x.exercise && x.exercise.id)
      .map((x) => ({ exercise: x.exercise as Exercise, sets: x.sets || 3, reps: parseReps(x.reps), weight: 0, rest: x.rest }))
    if (entries.length === 0) {
      toast(t('planWeek.startNoRoutine'), 'info')
      return
    }
    start(routine.name, entries)
    onClose()
  }

  const remove = () =>
    session &&
    confirm(
      t('planWeek.deleteConfirm', { title: session.title || t(`planWeek.sport.${session.sport}`) }),
      async () => {
        try {
          await api.coach.del(paths.planSession(session.id))
          toast(t('planWeek.deleted'), 'success')
          refreshPlan()
          onClose()
          onSaved()
        } catch (err) {
          toast(errorText(err), 'error')
        }
      },
      { title: t('planWeek.deleteTitle'), confirmLabel: t('planWeek.deleteAction') },
    )

  const startRoutineRow =
    showRoutine && session ? (
      <Button variant="tinted" block className="mt-2" onClick={startSession}>
        {t('planWeek.start')}
      </Button>
    ) : null

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={session ? t('planWeek.editTitle') : t('planWeek.newTitle')}
      footer={
        <div className="flex flex-col gap-2">
          {startRoutineRow}
          <div className="flex gap-2">
            {session && (
              <Button variant="gray" className="text-red hover:bg-red/10" onClick={remove}>
                {t('planWeek.delete')}
              </Button>
            )}
            <Button block className="flex-1" onClick={save} loading={busy}>
              {t('planWeek.save')}
            </Button>
          </div>
        </div>
      }
    >
      {sportRow}
      <Group>
        <FieldRow label={t('planWeek.date')}>
          {(fid, cls) => <input id={fid} type="date" value={d.date} onChange={(e) => setDraft({ ...d, date: e.target.value })} className={cls} />}
        </FieldRow>
        <FieldRow label={t('planWeek.title')}>
          {(fid, cls) => <input id={fid} value={d.title} onChange={(e) => setDraft({ ...d, title: e.target.value.slice(0, 100) })} placeholder={t(`planWeek.sport.${d.sport}`)} className={cls} />}
        </FieldRow>
        <FieldRow label={t('planWeek.duration')} unit={t('planWeek.durationUnit')}>
          {(fid, cls) => (
            <input
              id={fid}
              inputMode="numeric"
              value={d.duration}
              onChange={(e) => setDraft({ ...d, duration: e.target.value.replace(/[^\d]/g, '').slice(0, 4) })}
              placeholder="0"
              className={cn(cls, 'num')}
            />
          )}
        </FieldRow>
        {distance && (
          <FieldRow label={t('planWeek.distance')} unit={t('planWeek.distanceUnit')}>
            {(fid, cls) => (
              <input
                id={fid}
                inputMode="decimal"
                value={d.distance}
                onChange={(e) => setDraft({ ...d, distance: e.target.value.replace(/[^\d.,]/g, '').slice(0, 6) })}
                placeholder="0"
                className={cn(cls, 'num')}
              />
            )}
          </FieldRow>
        )}
        {showIntensity && (
          <Row title={t('planWeek.intensity')} accessory={
            <Segmented
              size="sm"
              label={t('planWeek.intensity')}
              value={d.intensity}
              onChange={(v) => setDraft({ ...d, intensity: v })}
              options={INTENSITIES.map((i) => ({ value: i, label: t(`planWeek.intensity.${i || 'none'}`) }))}
            />
          } />
        )}
        {showRoutine && (
          <Row
            title={t('planWeek.routine')}
            accessory={
              routines.data ? (
                <select
                  aria-label={t('planWeek.routine')}
                  value={d.routineId}
                  onChange={(e) => setDraft({ ...d, routineId: e.target.value })}
                  className="min-w-0 flex-1 appearance-none bg-transparent text-right text-body text-label2 focus:outline-none"
                >
                  <option value="">{t('planWeek.routine.none')}</option>
                  {routineOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : routines.error ? (
                <span className="text-footnote text-label2">{t('planWeek.routinesLoadError')}</span>
              ) : (
                <Spinner className="h-4 w-4" />
              )
            }
          />
        )}
        {showRoutine && <p className="px-1 pb-1 text-footnote text-label2">{t('planWeek.routine.hint')}</p>}
      </Group>
      {session && (
        <Group className="mb-0">
          <Row
            title={t('planWeek.completed')}
            accessory={
              <button
                type="button"
                aria-pressed={session.completed}
                onClick={() => {
                  const completed = !session.completed
                  api.coach
                    .put(paths.planSession(session.id), { ...payload(), completed })
                    .then(() => {
                      toast(t('planWeek.saved'), 'success')
                      refreshPlan()
                      onSaved()
                    })
                    .catch((err) => toast(errorText(err), 'error'))
                }}
                className={cn(
                  'flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors',
                  session.completed ? 'bg-green' : 'bg-fill dark:bg-[#767680]/40',
                )}
              >
                <span
                  className={cn('h-6 w-6 rounded-full bg-white shadow-thumb transition-transform', session.completed && 'translate-x-5')}
                />
              </button>
            }
          />
        </Group>
      )}
    </Sheet>
  )
}

/** The week's planned sessions, Mon to Sun, with week navigation. */
export function WeekView() {
  const { t } = useTranslation()
  const { toast } = useUI()
  const errorText = useErrorText()
  const [weekStart, setWeekStart] = useState(() => localDate(startOfWeek(new Date(), { weekStartsOn: 1 })))
  const [editing, setEditing] = useState<PlannedSession | null>(null)
  const [adding, setAdding] = useState<string | null>(null)

  const monday = parseDate(weekStart)
  const sunday = addDays(monday, 6)
  const range = `${fmtDate(monday, { month: 'short', day: 'numeric' })} – ${fmtDate(sunday, { month: 'short', day: 'numeric' })}`
  const isThisWeek = weekStart === localDate(startOfWeek(new Date(), { weekStartsOn: 1 }))

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => localDate(addDays(monday, i))), [weekStart])
  const { byDay, ...plan } = useWeekSessions(weekStart)

  const routines = useRoutines()

  const zones = useTrainingSummary().data?.pace_zones
  const choose = (s: PlannedSession, c: Choice) =>
    api.coach
      .put(paths.planSession(s.id), { ...chosen(s, c, zones), completed: false })
      .then(() => {
        toast(t('planWeek.saved'), 'success')
        refreshPlan()
      })
      .catch((err) => toast(errorText(err), 'error'))

  const toggle = (s: PlannedSession, completed: boolean) =>
    api.coach
      .put(paths.planSession(s.id), {
        date: s.date.slice(0, 10),
        sport: s.sport,
        title: s.title,
        duration_min: s.duration_min,
        distance_km: s.distance_km,
        intensity: s.intensity,
        notes: s.notes,
        routine_id: s.routine_id,
        completed,
      })
      .then(() => {
        toast(t('planWeek.saved'), 'success')
        refreshPlan()
      })
      .catch((err) => toast(errorText(err), 'error'))

  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-title3 font-bold">{t('planWeek.title')}</h2>
          <p className="num text-footnote text-label2">
            {range}
            {isThisWeek && ` · ${t('planWeek.meta')}`}
          </p>
        </div>
        <span className="flex items-center">
          <IconButton label={t('planWeek.prev')} tone="secondary" onClick={() => setWeekStart(localDate(addDays(monday, -7)))}>
            <ChevronLeft />
          </IconButton>
          {!isThisWeek && (
            <Button variant="plain" size="sm" className="mx-1" onClick={() => setWeekStart(localDate(startOfWeek(new Date(), { weekStartsOn: 1 })))}>
              {t('planWeek.today')}
            </Button>
          )}
          <IconButton label={t('planWeek.next')} tone="secondary" onClick={() => setWeekStart(localDate(addDays(monday, 7)))}>
            <ChevronRight />
          </IconButton>
        </span>
      </div>
      {plan.loading && !plan.data ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-3">
          {days.map((day) => (
            <DayRow
              key={day}
              day={day}
              sessions={byDay.get(day) ?? []}
              routines={routines}
              onChoose={choose}
              onEdit={(s) => setEditing(s)}
              onAdd={(d) => setAdding(d)}
              onToggle={toggle}
            />
          ))}
        </div>
      )}
      <SessionSheet
        key={editing?.id ?? adding ?? 'closed'}
        session={editing}
        date={adding ?? ''}
        routines={routines}
        onClose={() => {
          setEditing(null)
          setAdding(null)
        }}
        onSaved={() => {
          setEditing(null)
          setAdding(null)
        }}
      />
    </section>
  )
}
