import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { api, appUrl, ApiError } from '@shared/api'
import { useScoreboard } from '@shared/AppShell'
import { cn } from '@shared/cn'
import { fmtDate, fmtDuration, fmtNum, localDate } from '@shared/format'
import { useSession } from '@shared/session'
import { Button, buttonClasses, Field, Input, Meter, PageHeader, Panel, Tag } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { calculateGoals } from '../lib/goals'
import type { CoachSummary, FoodSummary, HealthActivity } from '../lib/types'

type Loaded<T> = { state: 'loading' } | { state: 'ok'; data: T } | { state: 'down' }

async function settle<T>(p: Promise<T>): Promise<Loaded<T>> {
  try {
    return { state: 'ok', data: await p }
  } catch (err) {
    console.error(err)
    return { state: 'down' }
  }
}

export default function Today() {
  const { t } = useTranslation()
  const { profile } = useSession()
  const [food, setFood] = useState<Loaded<FoodSummary>>({ state: 'loading' })
  const [coach, setCoach] = useState<Loaded<CoachSummary>>({ state: 'loading' })
  const [activities, setActivities] = useState<HealthActivity[]>([])

  const load = useCallback(async () => {
    const date = localDate()
    const [f, c, a] = await Promise.all([
      settle(api.food.get<FoodSummary>(`/api/summary/today?date=${date}`)),
      settle(api.coach.get<CoachSummary>(`/api/summary/today?date=${date}`)),
      settle(api.core.get<HealthActivity[]>('/api/health/activities?days=2')),
    ])
    setFood(f)
    setCoach(c)
    setActivities(a.state === 'ok' ? (a.data ?? []).filter((x) => localDate(new Date(x.start)) === date) : [])
  }, [])

  useEffect(() => {
    load()
    const onFocus = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onFocus)
    return () => document.removeEventListener('visibilitychange', onFocus)
  }, [load])

  const eaten = food.state === 'ok' ? food.data.calories : 0
  const healthBurn = activities.reduce((s, a) => s + (a.active_energy_kcal || 0), 0)
  const burned = Math.round((coach.state === 'ok' ? coach.data.calories_burned : 0) + healthBurn)
  const net = Math.max(0, eaten - burned)
  const left = profile.goal_calories - net
  const firstName = (profile.name || profile.username).split(' ')[0]

  useScoreboard(
    food.state === 'ok'
      ? [
          { label: t('today.board.net'), value: fmtNum(net), of: `/ ${fmtNum(profile.goal_calories)}`, alarm: left < 0 },
          { label: t('today.board.burned'), value: fmtNum(burned) },
        ]
      : [],
  )

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'today.morning' : hour < 18 ? 'today.afternoon' : 'today.evening'

  return (
    <>
      <PageHeader
        kicker={fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}
        title={t(greeting, { name: firstName })}
      />

      <WeighIn />

      {/* The score: what came in, what went out, what's left. */}
      <section aria-label={t('today.score')} className="mb-6 border-2 border-ink bg-board">
        <div className="grid grid-cols-3 divide-x divide-line">
          <ScoreCell label={t('today.eaten')} value={food.state === 'ok' ? fmtNum(eaten) : '–'} />
          <ScoreCell label={t('today.burned')} value={fmtNum(burned)} />
          <ScoreCell
            label={left < 0 ? t('today.over') : t('today.left')}
            value={food.state === 'ok' ? fmtNum(Math.abs(left)) : '–'}
            alarm={left < 0}
          />
        </div>
        <div className="border-t border-line px-4 py-3 text-sm text-muted">
          {food.state === 'down'
            ? t('today.foodDown')
            : t('today.netLine', { net: fmtNum(net), goal: fmtNum(profile.goal_calories) })}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <Panel
          className="lg:col-span-3"
          title={t('today.food')}
          action={
            <a href={appUrl('food', '/')} className="text-sm font-medium text-blueline hover:underline">
              {t('today.openFood')}
            </a>
          }
        >
          {food.state === 'loading' && <p className="text-sm text-muted">{t('common.loading')}</p>}
          {food.state === 'down' && <p className="text-sm text-muted">{t('today.foodDown')}</p>}
          {food.state === 'ok' && (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <Meter label={t('macro.protein')} value={food.data.protein} goal={profile.goal_protein} unit="g" />
                <Meter label={t('macro.carbs')} value={food.data.carbs} goal={profile.goal_carbs} unit="g" />
                <Meter label={t('macro.fat')} value={food.data.fat} goal={profile.goal_fat} unit="g" />
              </div>
              {food.data.items.length === 0 ? (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <p className="text-sm text-muted">{t('today.noFood')}</p>
                  <a href={appUrl('food', '/')} className={buttonClasses('goal', 'sm')}>
                    {t('today.logFood')}
                  </a>
                </div>
              ) : (
                <ul className="mt-5 divide-y divide-line border-t border-line">
                  {food.data.items.slice(-6).map((it, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-3 py-2 text-[15px]">
                      <span className="min-w-0 truncate">
                        <span className="mr-2 text-xs text-muted">{t(`meal.${it.meal}`, { defaultValue: it.meal })}</span>
                        {it.name}
                      </span>
                      <span className="num shrink-0 font-semibold">{fmtNum(it.calories)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Panel>

        <Panel
          className="lg:col-span-2"
          title={t('today.training')}
          action={
            <a href={appUrl('coach', '/')} className="text-sm font-medium text-blueline hover:underline">
              {t('today.openCoach')}
            </a>
          }
        >
          {coach.state === 'down' && <p className="mb-3 text-sm text-muted">{t('today.coachDown')}</p>}
          {(coach.state === 'ok' ? coach.data.workouts.length : 0) + activities.length === 0 ? (
            coach.state !== 'loading' && (
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-muted">{t('today.noTraining')}</p>
                <a href={appUrl('coach', '/')} className={buttonClasses('primary', 'sm')}>
                  {t('today.startSession')}
                </a>
              </div>
            )
          ) : (
            <ul className="divide-y divide-line">
              {coach.state === 'ok' &&
                coach.data.workouts.map((w, i) => (
                  <li key={`w${i}`} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0 truncate text-[15px]">{w}</span>
                    <Tag>{t('app.coach')}</Tag>
                  </li>
                ))}
              {activities.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px]">{a.name}</span>
                    <span className="num flex gap-3 text-sm text-muted">
                      <span>{fmtDuration(a.duration_sec)}</span>
                      <span>{fmtNum(a.active_energy_kcal)} kcal</span>
                    </span>
                  </span>
                  <Tag tone="blueline">{t('today.health')}</Tag>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <p className="mt-8 text-sm text-muted">
        <Link to="/ask" className="font-medium text-blueline hover:underline">
          {t('today.askLink')}
        </Link>
      </p>
    </>
  )
}

function ScoreCell({ label, value, alarm }: { label: string; value: string; alarm?: boolean }) {
  return (
    <div className="px-3 py-4 sm:px-5 sm:py-5">
      <div className="board-label text-muted">{label}</div>
      <div
        className={cn(
          'num mt-1 text-[40px] font-bold leading-none sm:text-[64px] lg:text-[80px]',
          alarm ? 'text-goal' : 'text-ink',
        )}
      >
        {value}
      </div>
    </div>
  )
}

/** Weekly weigh-in: shown when the weight is a week old. Recalculates goals. */
function WeighIn() {
  const { t } = useTranslation()
  const { profile, refreshProfile } = useSession()
  const { toast } = useUI()
  const [weight, setWeight] = useState('')
  const [saving, setSaving] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  const last = profile.last_weight_update ? new Date(profile.last_weight_update).getTime() : 0
  const due = !last || Number.isNaN(last) || Date.now() - last > 7 * 86400_000 || new Date(last).getFullYear() < 2000
  if (!due || dismissed) return null

  const save = async () => {
    const w = parseFloat(weight)
    if (!(w > 0)) return
    setSaving(true)
    try {
      await api.core.post('/api/measurements', { weight_kg: w })
      const goals = calculateGoals({ ...profile, current_weight: w })
      await api.core.put('/api/user/me/profile', {
        ...profile,
        current_weight: w,
        goal_calories: goals.goal_calories,
        goal_protein: goals.goal_protein,
        goal_carbs: goals.goal_carbs,
        goal_fat: goals.goal_fat,
        last_weight_update: new Date().toISOString(),
      })
      await refreshProfile()
      toast(t('weighIn.saved'), 'success')
    } catch (err) {
      console.error(err)
      toast(err instanceof ApiError ? err.message : t('common.error'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mb-6 flex flex-col gap-4 border border-blueline/40 border-l-4 border-l-blueline bg-board p-4 sm:flex-row sm:items-end">
      <div className="flex-1">
        <h2 className="font-display text-xl font-bold uppercase">{t('weighIn.title')}</h2>
        <p className="text-sm text-muted">{t('weighIn.desc')}</p>
      </div>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Field label={t('profile.weight')} unit="kg" className="w-28">
          {(id) => (
            <Input
              id={id}
              type="number"
              inputMode="decimal"
              step="0.1"
              placeholder={profile.current_weight ? String(profile.current_weight) : ''}
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              className="num text-lg"
            />
          )}
        </Field>
        <Button type="submit" loading={saving} disabled={!(parseFloat(weight) > 0)}>
          {t('common.save')}
        </Button>
        <Button variant="ghost" onClick={() => setDismissed(true)}>
          {t('weighIn.later')}
        </Button>
      </form>
    </section>
  )
}
