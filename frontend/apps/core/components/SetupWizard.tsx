import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, Flame, Scale, User } from 'lucide-react'
import { api, ApiError } from '@shared/api'
import { cn } from '@shared/cn'
import { fmtNum } from '@shared/format'
import { useSession } from '@shared/session'
import { Button, Group, IconTile, Rings, Row, tone, type Tone } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { calculateGoals, phase } from '../lib/goals'
import { bodyFrom, draftFrom, ProfileForm, type ProfileDraft } from './ProfileForm'

const STEPS = ['who', 'body', 'activity', 'goals'] as const
type Step = (typeof STEPS)[number]

const STEP_ICON: Record<Exclude<Step, 'goals'>, { tone: Tone; icon: ReactNode }> = {
  who: { tone: 'pink', icon: <User /> },
  body: { tone: 'purple', icon: <Scale /> },
  activity: { tone: 'orange', icon: <Flame /> },
}

/**
 * First-run setup, full screen like Apple's setup flows: one question per step,
 * a large centred title, inputs in groups, one Continue button at the bottom.
 */
export function SetupWizard({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const { t } = useTranslation()
  const { profile, refreshProfile } = useSession()
  const { toast } = useUI()
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFrom(profile))
  const [saving, setSaving] = useState(false)

  const body = bodyFrom(draft)
  const goals = calculateGoals(body)
  const current = STEPS[step]
  const last = step === STEPS.length - 1

  const canNext =
    current === 'who' ? body.name.length > 0 : current === 'body' ? body.height > 0 && body.current_weight > 0 : true

  const go = (d: number) => {
    setDir(d)
    setStep((s) => s + d)
  }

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

  const next = () => (last ? save() : canNext && go(1))

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-canvas" role="dialog" aria-modal="true" aria-label={t('setup.title')}>
      {/* Top bar: Back on the leading side, progress in the middle. */}
      <div className="mx-auto grid w-full max-w-xl shrink-0 grid-cols-[1fr_auto_1fr] items-center px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <div>
          {step > 0 ? (
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={saving}
              className="flex h-11 items-center gap-0.5 rounded-full pl-1 pr-3 text-body text-tint hover:bg-tint/10 disabled:opacity-40"
            >
              <ChevronLeft className="h-6 w-6" strokeWidth={2.5} aria-hidden />
              {t('common.back')}
            </button>
          ) : (
            onCancel && (
              <button type="button" onClick={onCancel} className="h-11 rounded-full px-3 text-body text-tint hover:bg-tint/10">
                {t('common.cancel')}
              </button>
            )
          )}
        </div>
        <div
          className="flex items-center gap-1.5"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-valuenow={step + 1}
          aria-label={t('setup.progress', { step: step + 1, total: STEPS.length })}
        >
          {STEPS.map((s, i) => (
            <span
              key={s}
              className={cn('h-[7px] rounded-full transition-all duration-300 ease-ios', i === step ? 'w-5 bg-label' : 'w-[7px]', i < step ? 'bg-label2' : i > step && 'bg-label3/60')}
            />
          ))}
        </div>
        <div />
      </div>

      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault()
          next()
        }}
      >
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <AnimatePresence mode="wait" initial={false} custom={dir}>
            <motion.div
              key={current}
              custom={dir}
              initial={{ opacity: 0, x: dir * 32 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -32 }}
              transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
              className="mx-auto w-full max-w-lg px-4 pb-8 pt-6 sm:pt-12"
            >
              <div className="mb-8 flex flex-col items-center text-center">
                {current === 'goals' ? (
                  <Rings
                    size={72}
                    rings={[
                      { value: 1, goal: 1, tone: 'move' },
                      { value: 1, goal: 1, tone: 'exercise' },
                      { value: 1, goal: 1, tone: 'stand' },
                    ]}
                  />
                ) : (
                  <IconTile tone={STEP_ICON[current].tone} size={64}>
                    {STEP_ICON[current].icon}
                  </IconTile>
                )}
                <h1 className="mt-5 text-large-title font-bold">{t(`setup.${current}.title`)}</h1>
                <p className="mt-2 max-w-md text-body text-label2">{t(`setup.${current}.desc`)}</p>
              </div>

              {current !== 'goals' ? (
                <ProfileForm value={draft} onChange={setDraft} sections={[current]} />
              ) : (
                <>
                  <div className="mb-7 text-center">
                    <p className="num text-[56px] font-bold leading-none text-move">{fmtNum(goals.goal_calories)}</p>
                    <p className="mt-1.5 text-subhead text-label2">
                      {t('setup.goals.daily', { phase: t(`phase.${phase(body.current_weight, body.target_weight)}`).toLowerCase() })}
                    </p>
                  </div>
                  <Group footer={t('setup.goals.how', { bmr: fmtNum(goals.bmr), tdee: fmtNum(goals.tdee) })}>
                    <MacroRow tone="exercise" label={t('macro.protein')} grams={goals.goal_protein} />
                    <MacroRow tone="stand" label={t('macro.carbs')} grams={goals.goal_carbs} />
                    <MacroRow tone="indigo" label={t('macro.fat')} grams={goals.goal_fat} />
                  </Group>
                  <p className="px-4 text-footnote text-label2">{t('setup.goals.gear')}</p>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="shrink-0 bg-canvas pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <div className="mx-auto w-full max-w-lg px-4">
            <Button type="submit" size="lg" block loading={saving} disabled={!canNext}>
              {last ? t('setup.finish') : t('setup.continue')}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}

function MacroRow({ tone: t, label, grams }: { tone: Tone; label: string; grams: number }) {
  return (
    <Row
      icon={<span className={cn('h-2.5 w-2.5 rounded-full', tone.bg[t])} aria-hidden />}
      title={label}
      value={`${fmtNum(grams)} g`}
      className="after:!left-[42px]"
    />
  )
}
