import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '@shared/api'
import { cn } from '@shared/cn'
import { fmtNum } from '@shared/format'
import { useSession } from '@shared/session'
import { Button, Stat } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { calculateGoals, phase } from '../lib/goals'
import { bodyFrom, draftFrom, ProfileForm, type ProfileDraft } from './ProfileForm'

const STEPS = ['who', 'body', 'activity', 'goals'] as const

/** First-run setup. Shown full screen until the profile has a name, gender and weight. */
export function SetupWizard({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const { profile, refreshProfile } = useSession()
  const { toast } = useUI()
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFrom(profile))
  const [saving, setSaving] = useState(false)

  const body = bodyFrom(draft)
  const goals = calculateGoals(body)
  const current = STEPS[step]

  const canNext =
    current === 'who'
      ? body.name.length > 0
      : current === 'body'
        ? body.height > 0 && body.current_weight > 0
        : true

  const save = async () => {
    setSaving(true)
    try {
      await api.core.put('/api/user/me/profile', {
        ...body,
        goal_calories: goals.goal_calories,
        goal_protein: goals.goal_protein,
        goal_carbs: goals.goal_carbs,
        goal_fat: goals.goal_fat,
        goal_water_ml: profile.goal_water_ml || 2500,
      })
      await refreshProfile()
      toast(t('setup.saved'), 'success')
      onDone()
    } catch (err) {
      console.error(err)
      toast(err instanceof ApiError ? err.message : t('common.error'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-ice">
      <div className="bg-sb text-sb-ink">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
          <span className="font-display text-xl font-bold uppercase tracking-board">{t('setup.title')}</span>
          <span className="num text-xl font-bold">
            {step + 1}
            <span className="text-sb-dim"> / {STEPS.length}</span>
          </span>
        </div>
        <div className="mx-auto grid max-w-2xl grid-cols-4 gap-1 px-4 pb-2">
          {STEPS.map((s, i) => (
            <span key={s} className={cn('h-1', i <= step ? 'bg-goal' : 'bg-white/15')} />
          ))}
        </div>
      </div>

      <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
        <h1 className="font-display text-4xl font-bold uppercase leading-none">{t(`setup.${current}.title`)}</h1>
        <p className="mb-6 mt-2 max-w-prose text-muted">{t(`setup.${current}.desc`)}</p>

        {current !== 'goals' ? (
          <ProfileForm value={draft} onChange={setDraft} sections={[current]} />
        ) : (
          <div className="space-y-6">
            <div className="border-2 border-ink bg-board p-5">
              <Stat
                size="lg"
                label={t('setup.goals.daily')}
                value={fmtNum(goals.goal_calories)}
                unit={t('unit.kcal')}
                sub={t(`phase.${phase(body.current_weight, body.target_weight)}`)}
              />
              <div className="mt-5 grid grid-cols-3 gap-4 border-t border-line pt-4">
                <Stat size="sm" label={t('macro.protein')} value={goals.goal_protein} unit="g" />
                <Stat size="sm" label={t('macro.carbs')} value={goals.goal_carbs} unit="g" />
                <Stat size="sm" label={t('macro.fat')} value={goals.goal_fat} unit="g" />
              </div>
            </div>
            <p className="text-sm text-muted">
              {t('setup.goals.how', { bmr: fmtNum(goals.bmr), tdee: fmtNum(goals.tdee) })}
            </p>
            <p className="text-sm text-muted">{t('setup.goals.gear')}</p>
          </div>
        )}
      </div>

      <div className="sticky bottom-0 border-t-2 border-ink bg-board pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <Button variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={step === 0 || saving}>
            {t('common.back')}
          </Button>
          {current === 'goals' ? (
            <Button variant="goal" size="lg" onClick={save} loading={saving}>
              {t('setup.finish')}
            </Button>
          ) : (
            <Button size="lg" onClick={() => setStep((s) => s + 1)} disabled={!canNext}>
              {t('common.next')}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
