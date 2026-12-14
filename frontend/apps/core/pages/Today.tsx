import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Line, LineChart, ResponsiveContainer, YAxis } from 'recharts'
import { Dumbbell, Flame, HeartPulse, MessageCircle, Scale, Utensils, Watch } from 'lucide-react'
import { api, appUrl, ApiError } from '@shared/api'
import { useChartColors } from '@shared/chart'
import { cn } from '@shared/cn'
import { fmtDate, fmtDuration, fmtNum, localDate } from '@shared/format'
import { useSession } from '@shared/session'
import { Button, buttonClasses, Card, Group, IconTile, PageHeader, ProgressBar, Rings, Row, SectionTitle, Stat, tone, type Tone } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { LinkCard, useMedia } from '../components/bits'
import { calculateGoals } from '../lib/goals'
import type { CoachSummary, FoodSummary, HealthActivity, HealthMetric } from '../lib/types'

/**
 * Daily active-energy target for the orange ring. The profile has no burn goal,
 * so this is a fixed, modest one (Apple Watch suggests a similar starting Move goal).
 */
const ACTIVE_GOAL_KCAL = 500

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
  const [hr, setHr] = useState<HealthMetric[]>([])

  const load = useCallback(async () => {
    const date = localDate()
    const [f, c, a, h] = await Promise.all([
      settle(api.food.get<FoodSummary>(`/api/summary/today?date=${date}`)),
      settle(api.coach.get<CoachSummary>(`/api/summary/today?date=${date}`)),
      settle(api.core.get<HealthActivity[]>('/api/health/activities?days=2')),
      settle(api.core.get<HealthMetric[]>('/api/health/metrics?name=heart%20rate&days=7')),
    ])
    setFood(f)
    setCoach(c)
    setActivities(a.state === 'ok' ? (a.data ?? []).filter((x) => localDate(new Date(x.start)) === date) : [])
    setHr(h.state === 'ok' ? h.data ?? [] : [])
  }, [])

  useEffect(() => {
    load()
    const onFocus = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onFocus)
    return () => document.removeEventListener('visibilitychange', onFocus)
  }, [load])

  const foodOk = food.state === 'ok'
  const eaten = foodOk ? food.data.calories : 0
  const protein = foodOk ? food.data.protein : 0
  const healthBurn = activities.reduce((s, a) => s + (a.active_energy_kcal || 0), 0)
  const burned = Math.round((coach.state === 'ok' ? coach.data.calories_burned : 0) + healthBurn)
  const net = Math.max(0, eaten - burned)
  const left = profile.goal_calories - net
  const sessions = (coach.state === 'ok' ? coach.data.workouts.length : 0) + activities.length

  return (
    <>
      <PageHeader kicker={fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })} title={t('today.title')} />

      {/* Activity rings: energy in, energy out, protein. */}
      <Card className="mb-3">
        <RingsHero
          rings={[
            { key: 'eaten', tone: 'move', value: eaten, goal: profile.goal_calories, unit: t('unit.kcal'), known: foodOk },
            { key: 'active', tone: 'orange', value: burned, goal: ACTIVE_GOAL_KCAL, unit: t('unit.kcal'), known: coach.state !== 'loading' },
            { key: 'protein', tone: 'exercise', value: protein, goal: profile.goal_protein, unit: t('unit.g'), known: foodOk },
          ]}
        />
        <div className="hairline-t mt-4 pt-3 text-subhead text-label2">
          {food.state === 'down' ? (
            t('today.foodDown')
          ) : food.state === 'loading' ? (
            ' '
          ) : left < 0 ? (
            <span className="text-red">{t('today.over', { kcal: fmtNum(-left) })}</span>
          ) : (
            t('today.left', { kcal: fmtNum(left) })
          )}
        </div>
      </Card>

      <WeighIn />

      <SectionTitle
        action={
          <a href={appUrl('food', '/')} className="text-body text-tint hover:opacity-70">
            {t('today.openFood')}
          </a>
        }
      >
        {t('today.food')}
      </SectionTitle>
      <div className="grid gap-3 md:grid-cols-2">
        <LinkCard href={appUrl('food', '/')} title={t('today.macros')} icon={<Utensils />} tone="move" meta={t('common.today')}>
          {food.state === 'down' ? (
            <p className="text-subhead text-label2">{t('today.foodDown')}</p>
          ) : (
            <>
              <Stat value={foodOk ? fmtNum(eaten) : '–'} unit={t('unit.kcal')} sub={t('today.ofGoal', { goal: fmtNum(profile.goal_calories) })} />
              <div className="mt-4 space-y-3">
                <ProgressBar label={t('macro.protein')} value={protein} goal={profile.goal_protein} unit="g" tone="exercise" />
                <ProgressBar label={t('macro.carbs')} value={foodOk ? food.data.carbs : 0} goal={profile.goal_carbs} unit="g" tone="stand" />
                <ProgressBar label={t('macro.fat')} value={foodOk ? food.data.fat : 0} goal={profile.goal_fat} unit="g" tone="indigo" />
              </div>
            </>
          )}
        </LinkCard>

        <Card title={t('today.logged')} icon={<Utensils />} tone="move" meta={foodOk && food.data.items.length > 0 ? t('today.items', { count: food.data.items.length }) : undefined}>
          {!foodOk ? (
            <p className="text-subhead text-label2">{food.state === 'down' ? t('today.foodDown') : t('common.loading')}</p>
          ) : food.data.items.length === 0 ? (
            <TileEmpty text={t('today.noFood')} action={<a href={appUrl('food', '/')} className={buttonClasses('tinted', 'sm')}>{t('today.logFood')}</a>} />
          ) : (
            <ul className="-mb-1">
              {food.data.items
                .slice(-5)
                .reverse()
                .map((it, i) => (
                  <li key={i} className="hairline-b flex items-baseline justify-between gap-3 py-2 last:shadow-none">
                    <span className="min-w-0">
                      <span className="block truncate text-body">{it.name}</span>
                      <span className="block text-footnote text-label2">{t(`meal.${it.meal}`, { defaultValue: it.meal })}</span>
                    </span>
                    <span className="num shrink-0 text-subhead text-label2">
                      {fmtNum(it.calories)} {t('unit.kcal')}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </Card>
      </div>

      <SectionTitle
        action={
          <a href={appUrl('coach', '/')} className="text-body text-tint hover:opacity-70">
            {t('today.openCoach')}
          </a>
        }
      >
        {t('today.training')}
      </SectionTitle>
      <div className="grid gap-3 md:grid-cols-2">
        <Card title={t('today.activeEnergy')} icon={<Flame />} tone="orange" meta={t('common.today')}>
          <Stat
            value={fmtNum(burned)}
            unit={t('unit.kcal')}
            sub={sessions > 0 ? t('today.fromSessions', { count: sessions }) : t('today.noBurn')}
          />
          <ProgressBar className="mt-4" value={burned} goal={ACTIVE_GOAL_KCAL} tone="orange" />
        </Card>

        <Card title={t('today.workouts')} icon={<Dumbbell />} tone="orange" meta={sessions > 0 ? t('today.sessions', { count: sessions }) : undefined}>
          {coach.state === 'down' && <p className="mb-2 text-footnote text-label2">{t('today.coachDown')}</p>}
          {sessions === 0 ? (
            coach.state !== 'loading' && (
              <TileEmpty
                text={t('today.noTraining')}
                action={
                  <a href={appUrl('coach', '/')} className={buttonClasses('tinted', 'sm')}>
                    {t('today.startWorkout')}
                  </a>
                }
              />
            )
          ) : (
            <ul className="-mb-1">
              {coach.state === 'ok' &&
                coach.data.workouts.map((w, i) => (
                  <li key={`w${i}`} className="hairline-b flex items-center gap-3 py-2 last:shadow-none">
                    <Dumbbell className="h-4 w-4 shrink-0 text-orange" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-body">{w}</span>
                    <span className="shrink-0 text-footnote text-label2">{t('app.coach')}</span>
                  </li>
                ))}
              {activities.map((a) => (
                <li key={a.id} className="hairline-b flex items-center gap-3 py-2 last:shadow-none">
                  <Watch className="h-4 w-4 shrink-0 text-orange" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body">{a.name}</span>
                    <span className="num block text-footnote text-label2">
                      {fmtDuration(a.duration_sec)}, {fmtNum(a.active_energy_kcal)} {t('unit.kcal')}
                    </span>
                  </span>
                  <span className="shrink-0 text-footnote text-label2">{t('today.health')}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <SectionTitle>{t('today.body')}</SectionTitle>
      <div className="grid gap-3 md:grid-cols-2">
        <WeightTile />
        <HeartTile metrics={hr} connected={!!profile.health_api_key} />
      </div>

      <Group className="mt-8">
        <Row
          to="/ask"
          icon={
            <IconTile tone="tint">
              <MessageCircle />
            </IconTile>
          }
          title={t('today.ask')}
          subtitle={t('today.askSub')}
        />
      </Group>
    </>
  )
}

interface RingItem {
  key: string
  tone: Tone
  value: number
  goal: number
  unit: string
  known: boolean
}

/** Rings on the leading side, the three numbers beside them, as Fitness does. */
function RingsHero({ rings }: { rings: RingItem[] }) {
  const { t } = useTranslation()
  const wide = useMedia('(min-width: 640px)')
  const size = wide ? 188 : 136
  return (
    <div className="flex items-center gap-5 sm:gap-10 sm:px-2 sm:py-2">
      <Rings
        size={size}
        rings={rings.map((r) => ({ value: r.known ? r.value : 0, goal: r.goal, tone: r.tone }))}
        label={rings.map((r) => `${t(`today.ring.${r.key}`)} ${Math.round(r.value)} / ${r.goal} ${r.unit}`).join(', ')}
      />
      <dl className="min-w-0 flex-1 space-y-2.5 sm:space-y-4">
        {rings.map((r) => (
          <div key={r.key} className="min-w-0">
            <dt className="text-subhead font-semibold">{t(`today.ring.${r.key}`)}</dt>
            <dd className={cn('num flex flex-wrap items-baseline font-semibold', tone.text[r.tone])}>
              <span className="text-title2 sm:text-title1">{r.known ? fmtNum(r.value) : '–'}</span>
              <span className="text-subhead sm:text-callout">
                /{fmtNum(r.goal)} {r.unit}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function TileEmpty({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-subhead text-label2">{text}</p>
      {action}
    </div>
  )
}

function WeightTile() {
  const { t } = useTranslation()
  const { profile } = useSession()
  const w = profile.current_weight
  const toGo = profile.target_weight ? w - profile.target_weight : 0
  const updated = profile.last_weight_update && new Date(profile.last_weight_update).getFullYear() > 2000 ? profile.last_weight_update : ''
  return (
    <Card to="/body" title={t('today.weight')} icon={<Scale />} tone="purple" meta={updated ? fmtDate(updated) : undefined}>
      <Stat
        value={w ? fmtNum(w, 1) : '–'}
        unit={t('unit.kg')}
        sub={
          profile.target_weight
            ? Math.abs(toGo) < 0.05
              ? t('today.atTarget')
              : t('today.toTarget', { kg: fmtNum(Math.abs(toGo), 1), target: fmtNum(profile.target_weight, 1) })
            : undefined
        }
      />
    </Card>
  )
}

function HeartTile({ metrics, connected }: { metrics: HealthMetric[]; connected: boolean }) {
  const { t } = useTranslation()
  const c = useChartColors()
  const latest = metrics[metrics.length - 1]
  if (!latest)
    return (
      <Card to="/settings" title={t('today.heartRate')} icon={<HeartPulse />} tone="red">
        <p className="text-subhead text-label2">{connected ? t('today.hrNone') : t('today.hrConnect')}</p>
      </Card>
    )
  const data = metrics.map((m) => ({ v: Math.round(m.avg || m.qty) }))
  return (
    <Card to="/progress" title={t('today.heartRate')} icon={<HeartPulse />} tone="red" meta={fmtDate(latest.date)}>
      <div className="flex items-end justify-between gap-4">
        <Stat
          value={Math.round(latest.avg || latest.qty)}
          unit={t('today.bpm')}
          sub={latest.min > 0 && latest.max > 0 ? t('today.hrRange', { min: Math.round(latest.min), max: Math.round(latest.max) }) : t('today.hrAvg')}
        />
        {data.length > 1 && (
          <div className="h-12 w-28 shrink-0" aria-hidden>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
                <YAxis hide domain={['dataMin - 2', 'dataMax + 2']} />
                <Line type="monotone" dataKey="v" stroke={c.red} strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Card>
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
    <Card
      className="mb-3"
      title={t('weighIn.title')}
      icon={<Scale />}
      tone="purple"
      action={
        <button type="button" onClick={() => setDismissed(true)} className="-my-2 -mr-2 h-9 rounded-full px-3 text-subhead text-tint hover:bg-tint/10">
          {t('weighIn.later')}
        </button>
      }
    >
      <p className="text-subhead text-label2">{t('weighIn.desc')}</p>
      <form
        className="mt-3 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label className="flex h-11 min-w-0 flex-1 items-center gap-1 rounded-md bg-fill px-3 focus-within:ring-4 focus-within:ring-tint/20">
          <span className="sr-only">{t('profile.weight')}</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.1"
            placeholder={profile.current_weight ? fmtNum(profile.current_weight, 1) : '0'}
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            className="num min-w-0 flex-1 bg-transparent text-title3 font-semibold placeholder:text-label3 focus:outline-none"
          />
          <span className="text-body text-label2">{t('unit.kg')}</span>
        </label>
        <Button type="submit" loading={saving} disabled={!(parseFloat(weight) > 0)}>
          {t('weighIn.log')}
        </Button>
      </form>
    </Card>
  )
}
