// Events and AI training plans (internal/coach/eventplan.go): a list of upcoming
// events with plan progress, and a sheet that asks the AI for a plan towards a new
// event, shows it week by week, and saves it.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { addDays } from 'date-fns'
import { Activity, Bike, Flag, Medal, Sparkles, Trash2, Trophy } from 'lucide-react'
import { api } from '@shared/api'
import { cn } from '@shared/cn'
import { fmtDate, fmtNum, localDate, parseDate } from '@shared/format'
import { Button, FieldRow, Group, IconButton, IconTile, Row, Segmented, Sheet, Spinner } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { fmtPace, invalidate, paths, useErrorText, useEvents, useTrainingSummary } from '../lib/data'
import { runSteps } from '../lib/run'
import { SeasonSheet } from './SeasonPlan'
import type { EventInput, EventSport, PlanPreview, PlanSessionDraft, TrainingEvent, TrainingSummary } from '../lib/types'

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

const num = (s: string) => {
  const n = parseFloat(s.replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : 0
}

function refreshAll() {
  invalidate('/api/plan', '/api/events')
}

/** Upcoming events with their plan progress, and the button to plan a new one. */
export function EventsSection() {
  const { t } = useTranslation()
  const { toast, confirm } = useUI()
  const errorText = useErrorText()
  const events = useEvents()
  const [open, setOpen] = useState(false)
  const [season, setSeason] = useState(false)

  const remove = (e: TrainingEvent) =>
    confirm(
      t('event.deleteConfirm', { name: e.name }),
      async () => {
        try {
          await api.coach.del(paths.event(e.id))
          toast(t('event.deleted'), 'success')
          refreshAll()
          events.reload()
        } catch (err) {
          toast(errorText(err), 'error')
        }
      },
      { title: t('event.deleteTitle'), confirmLabel: t('event.deleteAction') },
    )

  const upcoming = (events.data ?? []).filter((e) => e.days_to_go >= 0)

  return (
    <section className="mb-6">
      <Group
        header={t('event.section')}
        footer={upcoming.length === 0 ? t('event.empty') : undefined}
      >
        {upcoming.map((e) => (
          <Row
            key={e.id}
            icon={
              <IconTile tone={e.sport === 'cycling' ? 'indigo' : e.sport === 'multisport' || e.sport === 'hockey' ? 'purple' : 'green'} size={36}>
                {e.sport === 'hockey' ? <Trophy /> : <Flag />}
              </IconTile>
            }
            title={e.name}
            subtitle={[
              fmtDate(parseDate(e.date.slice(0, 10)), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
              e.distance_km > 0 ? t('planWeek.km', { km: fmtNum(e.distance_km, 1) }) : '',
              e.days_to_go === 0 ? t('event.today') : t('event.daysToGo', { count: e.days_to_go }),
              e.sessions_total > 0 ? t('event.progress', { done: e.sessions_done, total: e.sessions_total }) : '',
            ]
              .filter(Boolean)
              .join(' · ')}
            accessory={
              <IconButton label={t('event.delete')} tone="secondary" onClick={() => remove(e)}>
                <Trash2 />
              </IconButton>
            }
          />
        ))}
        <Row
          icon={
            <IconTile tone="purple" size={36}>
              <Sparkles />
            </IconTile>
          }
          title={t('event.new')}
          onClick={() => setOpen(true)}
        />
        <Row
          icon={
            <IconTile tone="purple" size={36}>
              <Trophy />
            </IconTile>
          }
          title={t('season.new')}
          onClick={() => setSeason(true)}
        />
      </Group>
      {events.loading && !events.data && <Spinner />}
      <SeasonSheet
        key={season ? 'season-open' : 'season-closed'}
        open={season}
        current={upcoming.filter((e) => e.sport === 'hockey')}
        onClose={() => setSeason(false)}
        onSaved={() => {
          setSeason(false)
          refreshAll()
          events.reload()
        }}
      />
      <EventPlanSheet
        key={open ? 'open' : 'closed'}
        open={open}
        onClose={() => setOpen(false)}
        onSaved={() => {
          setOpen(false)
          refreshAll()
          events.reload()
        }}
      />
    </section>
  )
}

interface Form {
  name: string
  date: string
  sport: EventSport
  distance: string
  goal: string
  volume: string
  perWeek: string
  days: string[]
}

/** The sheet: form → generate (AI, can take minutes) → preview per week → save. */
function EventPlanSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { t, i18n } = useTranslation()
  const { toast } = useUI()
  const errorText = useErrorText()
  const [f, setForm] = useState<Form>({
    name: '',
    date: localDate(addDays(new Date(), 70)),
    sport: 'running',
    distance: '',
    goal: '',
    volume: '',
    perWeek: '4',
    days: [...DAYS],
  })
  const [preview, setPreview] = useState<PlanPreview | null>(null)
  const [busy, setBusy] = useState<'generate' | 'save' | null>(null)

  const input = (): EventInput => ({
    name: f.name.trim(),
    date: f.date,
    sport: f.sport,
    distance_km: num(f.distance),
    goal: f.goal.trim(),
    current_volume: f.volume.trim(),
    sessions_per_week: Math.round(num(f.perWeek)) || 4,
    available_days: f.days,
    language: i18n.language.startsWith('nl') ? 'nl' : 'en',
  })

  const generate = async () => {
    if (!f.name.trim()) {
      toast(t('event.nameRequired'), 'error')
      return
    }
    setBusy('generate')
    try {
      setPreview(await api.coach.post<PlanPreview>(paths.eventPreview, input() as unknown as Record<string, unknown>))
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  const save = async () => {
    if (!preview) return
    setBusy('save')
    try {
      const sessions = preview.weeks.flatMap((w) => w.sessions)
      await api.coach.post(paths.events, { ...preview.event, sessions })
      toast(t('event.saved', { count: sessions.length }), 'success')
      onSaved()
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  const toggleDay = (d: string) =>
    setForm({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : DAYS.filter((x) => x === d || f.days.includes(x)) })

  const footer = preview ? (
    <div className="flex gap-2">
      <Button variant="gray" onClick={() => setPreview(null)} disabled={!!busy}>
        {t('event.back')}
      </Button>
      <Button variant="gray" onClick={generate} loading={busy === 'generate'} disabled={!!busy}>
        {t('event.regenerate')}
      </Button>
      <Button block className="flex-1" onClick={save} loading={busy === 'save'} disabled={!!busy}>
        {t('event.save')}
      </Button>
    </div>
  ) : (
    <div className="flex flex-col gap-2">
      <Button block icon={<Sparkles />} onClick={generate} loading={busy === 'generate'}>
        {t('event.generate')}
      </Button>
      {busy === 'generate' && <p className="text-center text-footnote text-label2">{t('event.generating')}</p>}
    </div>
  )

  return (
    <Sheet open={open} onClose={onClose} title={preview ? preview.event.name : t('event.newTitle')} footer={footer} wide>
      {preview ? (
        <PreviewWeeks preview={preview} />
      ) : (
        <>
          <Group>
            <Row
              title={t('event.sport')}
              accessory={
                <Segmented
                  size="sm"
                  label={t('event.sport')}
                  value={f.sport}
                  onChange={(v) => setForm({ ...f, sport: v })}
                  options={[
                    { value: 'running', label: t('planWeek.sport.running') },
                    { value: 'cycling', label: t('planWeek.sport.cycling') },
                    { value: 'multisport', label: t('planWeek.sport.multisport') },
                  ]}
                />
              }
            />
            <FieldRow label={t('event.name')}>
              {(id, cls) => (
                <input id={id} value={f.name} onChange={(e) => setForm({ ...f, name: e.target.value.slice(0, 100) })} placeholder={t('event.namePlaceholder')} className={cls} />
              )}
            </FieldRow>
            <FieldRow label={t('event.date')}>
              {(id, cls) => <input id={id} type="date" value={f.date} onChange={(e) => setForm({ ...f, date: e.target.value })} className={cls} />}
            </FieldRow>
            <FieldRow label={t('planWeek.distance')} unit={t('planWeek.distanceUnit')}>
              {(id, cls) => (
                <input
                  id={id}
                  inputMode="decimal"
                  value={f.distance}
                  onChange={(e) => setForm({ ...f, distance: e.target.value.replace(/[^\d.,]/g, '').slice(0, 6) })}
                  placeholder="0"
                  className={cn(cls, 'num')}
                />
              )}
            </FieldRow>
            <FieldRow label={t('event.goal')}>
              {(id, cls) => (
                <input id={id} value={f.goal} onChange={(e) => setForm({ ...f, goal: e.target.value.slice(0, 200) })} placeholder={t(f.sport === 'multisport' ? 'event.goalPlaceholderMulti' : 'event.goalPlaceholder')} className={cls} />
              )}
            </FieldRow>
          </Group>
          <RecordedTraining />
          <Group header={t('event.trainingHeader')} footer={t('event.daysHint')}>
            <FieldRow label={t('event.volume')}>
              {(id, cls) => (
                <input id={id} value={f.volume} onChange={(e) => setForm({ ...f, volume: e.target.value.slice(0, 300) })} placeholder={t('event.volumePlaceholder')} className={cls} />
              )}
            </FieldRow>
            <FieldRow label={t('event.perWeek')}>
              {(id, cls) => (
                <input
                  id={id}
                  inputMode="numeric"
                  value={f.perWeek}
                  onChange={(e) => setForm({ ...f, perWeek: e.target.value.replace(/[^\d]/g, '').slice(0, 2) })}
                  className={cn(cls, 'num')}
                />
              )}
            </FieldRow>
            <div className="flex flex-wrap gap-2 px-4 py-3">
              {DAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={f.days.includes(d)}
                  onClick={() => toggleDay(d)}
                  className={cn(
                    'h-9 min-w-11 rounded-full px-3 text-subhead font-medium transition-colors',
                    f.days.includes(d) ? 'bg-tint text-white' : 'bg-fill text-label2',
                  )}
                >
                  {t(`event.day.${d}`)}
                </button>
              ))}
            </div>
          </Group>
        </>
      )}
    </Sheet>
  )
}

/** The generated plan, one group per week. */
function PreviewWeeks({ preview }: { preview: PlanPreview }) {
  const { t } = useTranslation()
  const line = (s: PlanSessionDraft) => {
    const parts = [fmtDate(parseDate(s.date), { weekday: 'short', day: 'numeric', month: 'short' })]
    if (s.duration_min > 0) parts.push(t('planWeek.min', { min: fmtNum(s.duration_min) }))
    if (s.distance_km > 0) parts.push(t('planWeek.km', { km: fmtNum(s.distance_km, 1) }))
    if (s.intensity) parts.push(t(`planWeek.intensity.${s.intensity}`))
    return parts.join(' · ')
  }
  const total = preview.weeks.reduce((n, w) => n + w.sessions.length, 0)
  return (
    <>
      <p className="mb-3 text-subhead text-label2">
        {t('event.previewIntro', { count: total, weeks: preview.weeks.length })}
        {preview.warnings.length > 0 && ` ${preview.warnings.join(' ')}`}
      </p>
      {preview.weeks.map((w) => (
        <Group
          key={w.week}
          header={`${t('event.week', { n: w.week })} · ${fmtDate(parseDate(w.monday), { day: 'numeric', month: 'short' })}${w.focus ? ` · ${w.focus}` : ''}`}
          footer={w.sessions.length === 0 ? t('event.restWeek') : undefined}
        >
          {w.sessions.map((s, i) => (
            <Row
              key={`${s.date}-${i}`}
              icon={
                <IconTile tone={s.intensity === 'race' ? 'red' : s.sport === 'cycling' ? 'indigo' : s.sport === 'running' ? 'green' : s.sport === 'multisport' ? 'purple' : 'orange'} size={32}>
                  {s.intensity === 'race' ? <Flag /> : s.sport === 'cycling' ? <Bike /> : s.sport === 'multisport' ? <Medal /> : <Activity />}
                </IconTile>
              }
              title={s.title || t(`planWeek.sport.${s.sport}`)}
              subtitle={
                <>
                  <span className="num">{line(s)}</span>
                  {runSteps(s.run, t) && <span className="num mt-0.5 block text-footnote font-medium">{runSteps(s.run, t)}</span>}
                  {s.notes && <span className="mt-0.5 block text-footnote">{s.notes}</span>}
                </>
              }
            />
          ))}
        </Group>
      ))}
    </>
  )
}

/** What the AI will start from: recorded runs and rides, and estimated pace zones. */
function RecordedTraining() {
  const { t } = useTranslation()
  const summary = useTrainingSummary()
  const ts: TrainingSummary | undefined = summary.data
  if (!ts) return null
  const r = ts.running
  const c = ts.cycling
  const none = r.sessions_26w === 0 && c.sessions_26w === 0
  return (
    <Group header={t('event.recorded')} footer={none ? undefined : t('event.recordedHint')}>
      {none ? (
        <Row title={t('event.recordedNone')} />
      ) : (
        <>
          {r.sessions_26w > 0 && (
            <Row
              title={t('event.recordedRun', {
                perWeek: fmtNum(r.per_week_8w, 1),
                km: fmtNum(r.km_per_week_8w, 1),
                longest: fmtNum(r.longest_8w_km || r.longest_26w_km, 1),
                pace: fmtPace(r.typical_pace_sec_km),
              })}
            />
          )}
          {c.sessions_26w > 0 && (
            <Row
              title={
                c.sessions_8w > 0
                  ? t('event.recordedRide', { perWeek: fmtNum(c.per_week_8w, 1), km: fmtNum(c.km_per_week_8w, 1), speed: fmtNum(c.typical_speed_kmh ?? 0, 1) })
                  : t('event.recordedRideBreak', {
                      date: c.last_date ? fmtDate(parseDate(c.last_date), { day: 'numeric', month: 'short' }) : '–',
                      longest: fmtNum(c.longest_26w_km, 0),
                    })
              }
            />
          )}
          {ts.pace_zones.length > 0 && (
            <div className="px-4 py-3">
              <p className="mb-2 text-footnote text-label2">{t('event.zones', { from: ts.zones_from ?? '' })}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ts.pace_zones.map((z) => (
                  <div key={z.name} className="rounded-xl bg-fill/60 px-3 py-2">
                    <span className="block text-footnote text-label2">{t(`event.zone.${z.name}`)}</span>
                    <span className="num block text-subhead font-medium">
                      {fmtPace(z.fast)}–{fmtPace(z.slow)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </Group>
  )
}
