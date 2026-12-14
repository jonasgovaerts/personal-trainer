import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BookmarkPlus, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { api } from '@shared/api'
import { useScoreboard } from '@shared/AppShell'
import { cn } from '@shared/cn'
import { Button, Empty, IconButton, PageHeader, Rule, Segmented, Spinner, Tag } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { GearHint } from '../components/GearHint'
import { paths, useErrorText, type Loaded, useExercises, useHistory, useRoutines } from '../lib/data'
import { PLAN_REST, PLANS, type Intensity, type Plan, type PlanCategory } from '../lib/plans'
import { clearSession, countSets, loadSession, parseReps } from '../lib/session'
import { useStartSession, weekStats } from '../lib/start'
import type { Exercise, Routine } from '../lib/types'

type CategoryFilter = 'all' | PlanCategory

export default function Plans() {
  const { t } = useTranslation()
  const history = useHistory().data
  const routines = useRoutines()
  const week = weekStats(history)
  useScoreboard([
    { label: t('board.week'), value: week.sessions, of: t('board.sessions', { count: week.sessions }) },
    { label: t('board.sets'), value: week.sets },
  ])

  return (
    <>
      <PageHeader
        title={t('plans.title')}
        kicker={t('plans.kicker')}
        actions={
          <Link
            to="/builder"
            className="inline-flex h-10 items-center gap-2 border border-ink/80 px-4 font-display text-[15px] font-semibold uppercase tracking-board hover:bg-ink hover:text-ice"
          >
            <Plus className="h-4 w-4" aria-hidden />
            {t('plans.newRoutine')}
          </Link>
        }
      />
      <ResumeBanner />
      <GearHint />
      <MyRoutines routines={routines} />
      <PredefinedPlans onSaved={routines.reload} />
    </>
  )
}

/* ------------------------------------------------------------ resume banner */

function ResumeBanner() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { confirm } = useUI()
  const [saved, setSaved] = useState(() => loadSession())
  if (!saved) return null
  const { done, total } = countSets(saved.items)

  return (
    <div className="mb-6 flex flex-col gap-3 bg-sb p-4 text-sb-ink sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-board text-sb-dim">
          <span className="h-2 w-2 bg-goal" aria-hidden />
          {t('resume.label')}
        </p>
        <p className="truncate font-display text-2xl font-bold uppercase leading-tight">{saved.name}</p>
        <p className="num text-sm text-sb-dim">{t('resume.progress', { done, total })}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          onClick={() =>
            confirm(
              t('resume.discardConfirm'),
              () => {
                clearSession()
                setSaved(null)
              },
              { title: t('resume.discardTitle'), confirmLabel: t('resume.discard') },
            )
          }
          className="h-11 border border-sb-ink/25 px-4 font-display text-[15px] font-semibold uppercase tracking-board text-sb-ink hover:border-sb-ink"
        >
          {t('resume.discard')}
        </button>
        <Button variant="goal" size="lg" className="h-11" icon={<Play className="h-4 w-4" />} onClick={() => navigate('/session')}>
          {t('resume.action')}
        </Button>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------- my routines */

function MyRoutines({ routines }: { routines: Loaded<Routine[]> }) {
  const { t } = useTranslation()
  const { toast, confirm } = useUI()
  const errorText = useErrorText()
  const start = useStartSession()
  const { data, loading, error, reload } = routines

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

  const remove = (r: Routine) =>
    confirm(
      t('routines.deleteConfirm', { name: r.name }),
      async () => {
        try {
          await api.coach.del(`/api/routines/${r.id}`)
          toast(t('routines.deleted'), 'success')
          reload()
        } catch (err) {
          toast(errorText(err), 'error')
        }
      },
      { title: t('routines.deleteTitle'), confirmLabel: t('routines.deleteAction') },
    )

  return (
    <section className="mb-10">
      <Rule>{t('routines.title')}</Rule>
      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <p className="text-sm text-muted">{t('routines.loadError')}</p>
      ) : !data || data.length === 0 ? (
        <Empty
          title={t('routines.emptyTitle')}
          action={
            <Link
              to="/builder"
              className="inline-flex h-10 items-center gap-2 bg-ink px-4 font-display text-[15px] font-semibold uppercase tracking-board text-ice hover:bg-ink/90"
            >
              <Plus className="h-4 w-4" aria-hidden />
              {t('routines.emptyAction')}
            </Link>
          }
        >
          {t('routines.emptyBody')}
        </Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {data.map((r) => {
            const sets = r.exercises.reduce((n, x) => n + (x.sets || 0), 0)
            return (
              <li key={r.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-xl font-bold uppercase leading-tight">{r.name}</p>
                  <p className="num text-sm text-muted">
                    {t('routines.summary', { count: r.exercises.length, sets })}
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-sm text-muted">
                    {r.exercises.map((x) => x.exercise?.name).filter(Boolean).join(', ')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button size="sm" icon={<Play className="h-3.5 w-3.5" />} onClick={() => startRoutine(r)}>
                    {t('routines.start')}
                  </Button>
                  <Link
                    to={`/builder/${r.id}`}
                    aria-label={t('routines.edit', { name: r.name })}
                    title={t('common.edit')}
                    className="inline-flex h-9 w-9 items-center justify-center border border-transparent text-muted hover:border-line hover:bg-board hover:text-ink"
                  >
                    <Pencil className="h-4 w-4" aria-hidden />
                  </Link>
                  <IconButton label={t('routines.delete', { name: r.name })} tone="danger" onClick={() => remove(r)}>
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/* -------------------------------------------------------- predefined plans */

function PredefinedPlans({ onSaved }: { onSaved: () => void }) {
  const { t } = useTranslation()
  const [cat, setCat] = useState<CategoryFilter>('all')
  const { data: mine, loading, error } = useExercises(false)

  // Plans reference hockey exercises by name; resolve them against what the
  // user's gear allows. A hockey match wins over a same-named library entry.
  const byName = useMemo(() => {
    const m = new Map<string, Exercise>()
    for (const e of mine ?? []) {
      const k = e.name.toLowerCase()
      const prev = m.get(k)
      if (!prev || (e.source === 'hockey' && prev.source !== 'hockey')) m.set(k, e)
    }
    return m
  }, [mine])

  const plans = cat === 'all' ? PLANS : PLANS.filter((p) => p.category === cat)
  const cats: CategoryFilter[] = ['all', 'full', 'lower', 'upper', 'core']

  return (
    <section>
      <Rule>{t('plans.section')}</Rule>
      <div className="scroll-thin -mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <Segmented value={cat} onChange={setCat} options={cats.map((c) => ({ value: c, label: t(`plans.cat.${c}`) }))} />
      </div>
      {loading && !mine ? (
        <Spinner />
      ) : (
        <>
          {error && <p className="mb-4 text-sm text-muted">{t('plans.gearUnknown')}</p>}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {plans.map((p) => (
              <PlanCard key={p.id} plan={p} byName={byName} onSaved={onSaved} />
            ))}
          </div>
        </>
      )}
    </section>
  )
}

function IntensityBars({ level }: { level: Intensity }) {
  const { t } = useTranslation()
  const n = { medium: 1, high: 2, veryHigh: 3 }[level]
  return (
    <span className="inline-flex items-center gap-1.5" title={t(`plans.intensity.${level}`)}>
      <span className="flex items-end gap-[2px]" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className={cn('w-[5px]', i <= n ? 'bg-ink' : 'bg-line')} style={{ height: 4 + i * 3 }} />
        ))}
      </span>
      <span>{t(`plans.intensity.${level}`)}</span>
    </span>
  )
}

function PlanCard({ plan, byName, onSaved }: { plan: Plan; byName: Map<string, Exercise>; onSaved: () => void }) {
  const { t } = useTranslation()
  const { toast } = useUI()
  const errorText = useErrorText()
  const start = useStartSession()
  const [saving, setSaving] = useState(false)
  const name = t(`plan.${plan.id}.name`)
  const resolved = plan.exercises.map((pe) => ({ pe, ex: byName.get(pe.name.toLowerCase()) }))
  const missing = resolved.filter((r) => !r.ex).length

  const startPlan = () =>
    start(
      name,
      resolved
        .filter((r) => r.ex)
        .map((r) => ({ exercise: r.ex as Exercise, sets: r.pe.sets, reps: r.pe.reps, weight: r.pe.weight, rest: PLAN_REST })),
    )

  const saveAsRoutine = async () => {
    const exercises = resolved
      .filter((r) => r.ex)
      .map((r, i) => ({
        exercise_id: (r.ex as Exercise).id,
        sets: r.pe.sets,
        reps: String(r.pe.reps),
        rest: PLAN_REST,
        position: i,
      }))
    if (exercises.length === 0) {
      toast(t('plans.saveNoMatch'), 'error')
      return
    }
    setSaving(true)
    try {
      await api.coach.post(paths.routines, { name, exercises })
      toast(missing > 0 ? t('plans.savedSkipped', { count: missing }) : t('plans.saved'), 'success')
      onSaved()
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className="flex flex-col border border-line bg-board">
      <header className="border-b border-line p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted">
          <span className="flex gap-1.5">
            <Tag>{t(`plans.cat.${plan.category}`)}</Tag>
            {missing > 0 && <Tag tone="ink">{t('plans.missingGear')}</Tag>}
          </span>
          <span className="flex items-center gap-3 font-display font-medium uppercase tracking-board">
            <span className="num">{t('plans.minutes', { count: plan.minutes })}</span>
            <IntensityBars level={plan.intensity} />
          </span>
        </div>
        <h3 className="mt-3 font-display text-[26px] font-bold uppercase leading-[0.95]">{name}</h3>
        <p className="mt-1.5 text-sm text-muted">{t(`plan.${plan.id}.desc`)}</p>
      </header>
      <ol className="flex-1 divide-y divide-line px-4 py-1">
        {resolved.map(({ pe, ex }, i) => (
          <li key={i} className="flex items-baseline gap-3 py-1.5 text-sm">
            <span className="num w-4 shrink-0 text-right text-muted">{i + 1}</span>
            <span className={cn('min-w-0 flex-1 truncate', !ex && 'text-muted line-through')}>{pe.name}</span>
            <span className="num shrink-0 text-[15px] text-muted">
              {pe.sets}×{pe.reps}
              {pe.weight > 0 && <span className="ml-2 text-ink">{pe.weight} kg</span>}
            </span>
          </li>
        ))}
      </ol>
      {missing > 0 && <p className="px-4 pb-2 text-xs text-muted">{t('plans.missingBody', { count: missing })}</p>}
      <footer className="flex gap-2 border-t border-line p-3">
        <Button className="flex-1" icon={<Play className="h-4 w-4" />} disabled={missing > 0} onClick={startPlan}>
          {t('plans.start')}
        </Button>
        <IconButton label={t('plans.saveAsRoutine')} onClick={saveAsRoutine} disabled={saving}>
          <BookmarkPlus className="h-5 w-5" />
        </IconButton>
      </footer>
    </article>
  )
}
