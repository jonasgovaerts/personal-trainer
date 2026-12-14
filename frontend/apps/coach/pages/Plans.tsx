import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ListOrdered, Lock, Pencil, Plus, Timer } from 'lucide-react'
import { api } from '@shared/api'
import { cn } from '@shared/cn'
import { fmtNum } from '@shared/format'
import { Button, Card, Group, IconButton, IconTile, PageHeader, Rings, Row, SectionTitle, Sheet, Spinner, Stat } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { ExerciseThumb } from '../components/ExerciseTile'
import { GearHint } from '../components/GearHint'
import { Capsule, CapsuleRow } from '../components/kit'
import { PlanArt } from '../components/PlanArt'
import { paths, useErrorText, type Loaded, useExercises, useHistory, useRoutines } from '../lib/data'
import { PLAN_REST, PLANS, type Plan, type PlanCategory, type PlanExercise } from '../lib/plans'
import { clearSession, countSets, loadSession, parseReps } from '../lib/session'
import { useStartSession, weekStats } from '../lib/start'
import type { Equipment, Exercise, Routine } from '../lib/types'
import { useVocab } from '../lib/vocab'

type CategoryFilter = 'all' | PlanCategory

export default function Plans() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const routines = useRoutines()

  return (
    <>
      <PageHeader
        title={t('plans.title')}
        actions={
          <IconButton label={t('plans.newRoutine')} onClick={() => navigate('/builder')}>
            <Plus />
          </IconButton>
        }
      />
      <ContinueCard />
      <GearHint />
      <ThisWeek />
      <MyRoutines routines={routines} />
      <PredefinedPlans onSaved={routines.reload} />
    </>
  )
}

/* ---------------------------------------------------------- continue tile */

function ContinueCard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { confirm } = useUI()
  const [saved, setSaved] = useState(() => loadSession())
  if (!saved) return null
  const { done, total } = countSets(saved.items)
  const elapsed = Math.floor((Date.now() - saved.startedAt) / 1000)

  const discard = () =>
    confirm(
      t('resume.discardConfirm'),
      () => {
        clearSession()
        setSaved(null)
      },
      { title: t('resume.discardTitle'), confirmLabel: t('resume.discard') },
    )

  return (
    <Card
      title={t('resume.label')}
      icon={<Timer />}
      tone="orange"
      className="mb-7"
      action={
        <Button variant="plain" size="sm" className="-mr-2 text-red hover:bg-red/10" onClick={discard}>
          {t('resume.discard')}
        </Button>
      }
    >
      <div className="flex items-center gap-4">
        <Rings rings={[{ value: done, goal: total, tone: 'orange' }]} size={72} stroke={10} label={t('resume.progress', { done, total })}>
          <span className="num text-subhead font-bold">{total ? Math.round((done / total) * 100) : 0}%</span>
        </Rings>
        <div className="min-w-0 flex-1">
          <p className="truncate text-title3 font-bold">{saved.name}</p>
          <p className="text-subhead text-label2">{t('resume.progress', { done, total })}</p>
          <p className="num text-footnote text-label2">{t('resume.started', { count: Math.max(1, Math.round(elapsed / 60)) })}</p>
        </div>
        <Button className="hidden sm:inline-flex" onClick={() => navigate('/session')}>
          {t('resume.action')}
        </Button>
      </div>
      <Button block className="mt-4 sm:hidden" onClick={() => navigate('/session')}>
        {t('resume.action')}
      </Button>
    </Card>
  )
}

/* -------------------------------------------------------------- this week */

function ThisWeek() {
  const { t } = useTranslation()
  const history = useHistory().data
  if (!history) return null
  const week = weekStats(history)
  return (
    <Card title={t('week.title')} tone="orange" meta={t('week.since')} to="/history" className="mb-7">
      <div className="flex gap-8">
        <Stat value={week.sessions} unit={t('week.sessions', { count: week.sessions })} />
        <Stat value={week.sets} unit={t('week.sets', { count: week.sets })} />
      </div>
    </Card>
  )
}

/* -------------------------------------------------------------- my routines */

function MyRoutines({ routines }: { routines: Loaded<Routine[]> }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { toast } = useUI()
  const start = useStartSession()
  const { data, loading, error } = routines

  const startRoutine = (r: Routine) => {
    const entries = r.exercises
      .filter((x) => x.exercise && x.exercise.id)
      .map((x) => ({ exercise: x.exercise as Exercise, sets: x.sets || 3, reps: parseReps(x.reps), weight: 0, rest: x.rest }))
    if (entries.length === 0) {
      toast(t('routines.emptyRoutine'), 'error')
      return
    }
    start(r.name, entries)
  }

  return (
    <section className="mb-2">
      <SectionTitle>{t('routines.title')}</SectionTitle>
      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <Group>
          <Row title={t('routines.loadError')} onClick={routines.reload} chevron={false} />
        </Group>
      ) : !data || data.length === 0 ? (
        <Group footer={t('routines.emptyBody')}>
          <Row
            icon={
              <IconTile tone="gray">
                <Plus />
              </IconTile>
            }
            title={t('routines.emptyAction')}
            to="/builder"
          />
        </Group>
      ) : (
        <Group>
          {data.map((r) => {
            const sets = r.exercises.reduce((n, x) => n + (x.sets || 0), 0)
            return (
              <Row
                key={r.id}
                className="after:left-[64px]"
                icon={
                  <IconTile tone="gray" size={36}>
                    <ListOrdered />
                  </IconTile>
                }
                title={r.name}
                subtitle={t('routines.summary', { count: r.exercises.length, sets })}
                accessory={
                  <span className="flex shrink-0 items-center">
                    <IconButton label={t('routines.edit', { name: r.name })} tone="secondary" onClick={() => navigate(`/builder/${r.id}`)}>
                      <Pencil />
                    </IconButton>
                    <Button variant="tinted" size="sm" onClick={() => startRoutine(r)}>
                      {t('routines.start')}
                    </Button>
                  </span>
                }
              />
            )
          })}
        </Group>
      )}
    </section>
  )
}

/* -------------------------------------------------------- predefined plans */

interface Resolved {
  pe: PlanExercise
  /** The exercise as the user's gear allows it; undefined when gear is missing. */
  ex?: Exercise
  /** The exercise regardless of gear, for its picture and gear list. */
  any?: Exercise
}

interface PlanView {
  plan: Plan
  items: Resolved[]
  missing: number
  /** Gear the plan uses, beyond bodyweight. */
  gear: string[]
  /** Gear the user lacks for the missing exercises. */
  lacking: string[]
}

/** Index a list by lower-case name; a hockey entry wins over a same-named library one. */
function byName(list: Exercise[] | undefined) {
  const m = new Map<string, Exercise>()
  for (const e of list ?? []) {
    const k = e.name.toLowerCase()
    const prev = m.get(k)
    if (!prev || (e.source === 'hockey' && prev.source !== 'hockey')) m.set(k, e)
  }
  return m
}

/** Gear an exercise needs; empty when bodyweight (or nothing) will do. */
function gearOf(e: Exercise | undefined): Equipment[] {
  const eq = e?.equipment ?? []
  if (eq.length === 0 || eq.some((q) => q.key === 'bodyweight')) return []
  return eq
}

function usePlanViews(): { views: PlanView[]; loading: boolean; error: boolean } {
  const v = useVocab()
  const mine = useExercises(false)
  const all = useExercises(true)

  const views = useMemo(() => {
    const allowed = byName(mine.data)
    const every = byName(all.data)
    return PLANS.map((plan) => {
      const items = plan.exercises.map((pe) => {
        const k = pe.name.toLowerCase()
        return { pe, ex: allowed.get(k), any: allowed.get(k) ?? every.get(k) }
      })
      const gear = new Set<string>()
      const lacking = new Set<string>()
      for (const it of items) {
        for (const q of gearOf(it.any)) {
          gear.add(v.gear(q))
          if (!it.ex) lacking.add(v.gear(q))
        }
      }
      return {
        plan,
        items,
        missing: items.filter((it) => !it.ex).length,
        gear: [...gear],
        lacking: [...lacking],
      }
    })
  }, [mine.data, all.data, v])

  return { views, loading: mine.loading && !mine.data, error: mine.error }
}

function PredefinedPlans({ onSaved }: { onSaved: () => void }) {
  const { t } = useTranslation()
  const [cat, setCat] = useState<CategoryFilter>('all')
  const [open, setOpen] = useState<string | null>(null)
  const { views, loading, error } = usePlanViews()

  const shown = cat === 'all' ? views : views.filter((p) => p.plan.category === cat)
  // Plans you can do first, keeping the catalogue order otherwise.
  const ordered = [...shown].sort((a, b) => Number(a.missing > 0) - Number(b.missing > 0))
  const cats: CategoryFilter[] = ['all', 'full', 'lower', 'upper', 'core']
  const current = views.find((p) => p.plan.id === open) ?? null

  return (
    <section>
      <SectionTitle>{t('plans.section')}</SectionTitle>
      <div className="mb-4">
        <CapsuleRow label={t('plans.categories')}>
          {cats.map((c) => (
            <Capsule key={c} selected={cat === c} onClick={() => setCat(c)}>
              {t(`plans.cat.${c}`)}
            </Capsule>
          ))}
        </CapsuleRow>
      </div>
      {loading ? (
        <Spinner />
      ) : (
        <>
          {error && <p className="mb-4 px-1 text-footnote text-label2">{t('plans.gearUnknown')}</p>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ordered.map((p) => (
              <PlanCard key={p.plan.id} view={p} onOpen={() => setOpen(p.plan.id)} />
            ))}
          </div>
        </>
      )}
      <PlanSheet view={current} onClose={() => setOpen(null)} onSaved={onSaved} />
    </section>
  )
}

function PlanCard({ view, onOpen }: { view: PlanView; onOpen: () => void }) {
  const { t } = useTranslation()
  const { plan, missing, gear, lacking } = view
  const locked = missing > 0

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex flex-col overflow-hidden rounded-xl bg-card text-left transition-transform active:scale-[0.985]"
      aria-label={`${t(`plan.${plan.id}.name`)}${locked ? `, ${t('plans.lockedShort')}` : ''}`}
    >
      <PlanArt category={plan.category} locked={locked} className="flex h-[112px] flex-col justify-between p-4">
        <span className="flex items-center gap-1.5 text-subhead font-semibold">
          {locked && <Lock className="h-4 w-4" strokeWidth={2.5} aria-hidden />}
          {t(`plans.cat.${plan.category}`)}
        </span>
        <span className="num flex items-baseline gap-1">
          <span className="text-title1 font-bold">{plan.minutes}</span>
          <span className="text-subhead font-semibold opacity-80">{t('unit.min')}</span>
        </span>
      </PlanArt>
      <div className={cn('flex flex-1 flex-col p-4', locked && 'opacity-60')}>
        <p className="text-headline">{t(`plan.${plan.id}.name`)}</p>
        <p className="mt-0.5 line-clamp-2 text-subhead text-label2">{t(`plan.${plan.id}.desc`)}</p>
        <p className="mt-3 text-footnote text-label2">
          {t('plans.meta', { count: plan.exercises.length, intensity: t(`plans.intensity.${plan.intensity}`).toLocaleLowerCase() })}
        </p>
        <p className="mt-0.5 line-clamp-1 text-footnote text-label2">
          {gear.length ? gear.join(', ') : t('plans.noGear')}
        </p>
      </div>
      {locked && (
        <p className="flex items-start gap-1.5 px-4 pb-4 text-footnote text-label2">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{lacking.length ? t('plans.needs', { gear: lacking.join(', ') }) : t('plans.missingBody', { count: missing })}</span>
        </p>
      )}
    </button>
  )
}

function PlanSheet({ view, onClose, onSaved }: { view: PlanView | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation()
  const { toast } = useUI()
  const v = useVocab()
  const errorText = useErrorText()
  const start = useStartSession()
  const [saving, setSaving] = useState(false)
  // Keep the last plan while the sheet animates out.
  const [last, setLast] = useState<PlanView | null>(view)
  if (view && view !== last) setLast(view)
  const p = view ?? last

  const name = p ? t(`plan.${p.plan.id}.name`) : ''
  const locked = !!p && p.missing > 0

  const startPlan = () => {
    if (!p) return
    onClose()
    start(
      name,
      p.items
        .filter((r) => r.ex)
        .map((r) => ({ exercise: r.ex as Exercise, sets: r.pe.sets, reps: r.pe.reps, weight: r.pe.weight, rest: PLAN_REST })),
    )
  }

  const saveAsRoutine = async () => {
    if (!p) return
    const exercises = p.items
      .filter((r) => r.ex)
      .map((r, i) => ({ exercise_id: (r.ex as Exercise).id, sets: r.pe.sets, reps: String(r.pe.reps), rest: PLAN_REST, position: i }))
    if (exercises.length === 0) {
      toast(t('plans.saveNoMatch'), 'error')
      return
    }
    setSaving(true)
    try {
      await api.coach.post(paths.routines, { name, exercises })
      toast(p.missing > 0 ? t('plans.savedSkipped', { count: p.missing }) : t('plans.saved'), 'success')
      onSaved()
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  const totalSets = p ? p.plan.exercises.reduce((n, x) => n + x.sets, 0) : 0

  return (
    <Sheet
      open={!!view}
      onClose={onClose}
      title={name}
      footer={
        p && (
          <>
            <Button variant="gray" onClick={saveAsRoutine} loading={saving}>
              {t('plans.saveAsRoutine')}
            </Button>
            <Button className="flex-1 sm:flex-none" onClick={startPlan} disabled={locked}>
              {t('plans.start')}
            </Button>
          </>
        )
      }
    >
      {p && (
        <>
          <PlanArt category={p.plan.category} locked={locked} className="mb-4 flex h-36 flex-col justify-end rounded-xl p-5">
            <span className="text-subhead font-semibold">{t(`plans.cat.${p.plan.category}`)}</span>
            <span className="text-title2 font-bold">{name}</span>
          </PlanArt>
          <p className="mb-5 px-1 text-body text-label2">{t(`plan.${p.plan.id}.desc`)}</p>

          <Group footer={locked ? t('plans.lockedFooter', { gear: p.lacking.join(', ') || '–' }) : undefined}>
            <Row title={t('plans.duration')} value={t('plans.minutes', { count: p.plan.minutes })} />
            <Row title={t('plans.exercises')} value={t('plans.exerciseSets', { count: p.plan.exercises.length, sets: fmtNum(totalSets) })} />
            <Row title={t('plans.intensityLabel')} value={t(`plans.intensity.${p.plan.intensity}`)} />
            <Row title={t('plans.gearLabel')} value={p.gear.length ? p.gear.join(', ') : t('plans.noGear')} />
          </Group>

          <Group header={t('plans.exercises')}>
            {p.items.map(({ pe, ex, any }, i) => (
              <Row
                key={i}
                className={cn('after:left-[72px]', !ex && 'opacity-50')}
                icon={<ExerciseThumb exercise={any ?? { name: pe.name, body_part: '', image_url: '' }} />}
                title={pe.name}
                subtitle={
                  ex
                    ? pe.weight > 0
                      ? t('plans.prescriptionWeighted', { sets: pe.sets, reps: pe.reps, kg: fmtNum(pe.weight) })
                      : t('plans.prescription', { sets: pe.sets, reps: pe.reps })
                    : t('plans.needs', { gear: gearOf(any).map((q) => v.gear(q)).join(', ') || '–' })
                }
              />
            ))}
          </Group>
        </>
      )}
    </Sheet>
  )
}
