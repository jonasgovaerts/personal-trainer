import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, RefreshCw } from 'lucide-react'
import { api, appUrl, ApiError } from '@shared/api'
import { fmtNum } from '@shared/format'
import { useSession } from '@shared/session'
import { Button, buttonClasses, Field, IconButton, Input, PageHeader, Panel } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { bodyFrom, draftFrom, ProfileForm, type ProfileDraft } from '../components/ProfileForm'
import { calculateGoals, phase } from '../lib/goals'

export default function Settings({ onRerunSetup }: { onRerunSetup: () => void }) {
  const { t } = useTranslation()
  const { profile, refreshProfile } = useSession()
  const { toast } = useUI()
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFrom(profile))
  const [goals, setGoals] = useState({
    goal_calories: String(profile.goal_calories || ''),
    goal_protein: String(profile.goal_protein || ''),
    goal_carbs: String(profile.goal_carbs || ''),
    goal_fat: String(profile.goal_fat || ''),
    goal_water_ml: String(profile.goal_water_ml || 2500),
  })
  const [saving, setSaving] = useState(false)

  const body = bodyFrom(draft)
  const calc = calculateGoals(body)
  const differs =
    Number(goals.goal_calories) !== calc.goal_calories ||
    Number(goals.goal_protein) !== calc.goal_protein ||
    Number(goals.goal_carbs) !== calc.goal_carbs ||
    Number(goals.goal_fat) !== calc.goal_fat

  const useCalculated = () =>
    setGoals((g) => ({
      ...g,
      goal_calories: String(calc.goal_calories),
      goal_protein: String(calc.goal_protein),
      goal_carbs: String(calc.goal_carbs),
      goal_fat: String(calc.goal_fat),
    }))

  const save = async () => {
    setSaving(true)
    try {
      await api.core.put('/api/user/me/profile', {
        ...body,
        goal_calories: Math.round(Number(goals.goal_calories)) || calc.goal_calories,
        goal_protein: Math.round(Number(goals.goal_protein)) || calc.goal_protein,
        goal_carbs: Math.round(Number(goals.goal_carbs)) || calc.goal_carbs,
        goal_fat: Math.round(Number(goals.goal_fat)) || calc.goal_fat,
        goal_water_ml: Math.round(Number(goals.goal_water_ml)) || 2500,
        last_weight_update:
          body.current_weight !== profile.current_weight ? new Date().toISOString() : profile.last_weight_update,
      })
      await refreshProfile()
      toast(t('settings.saved'), 'success')
    } catch (err) {
      console.error(err)
      toast(err instanceof ApiError ? err.message : t('common.error'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const goalField = (k: keyof typeof goals, label: string, unit: string) => (
    <Field label={label} unit={unit}>
      {(id) => (
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          value={goals[k]}
          onChange={(e) => setGoals((g) => ({ ...g, [k]: e.target.value }))}
          className="num text-lg"
        />
      )}
    </Field>
  )

  return (
    <>
      <PageHeader
        title={t('settings.title')}
        actions={
          <Button variant="goal" onClick={save} loading={saving}>
            {t('settings.save')}
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t('settings.profile')}>
          <ProfileForm value={draft} onChange={setDraft} />
        </Panel>

        <div className="space-y-6">
          <Panel title={t('settings.goals')}>
            <div className="mb-4 border-l-4 border-blueline bg-ice px-4 py-3 text-sm">
              <p>
                {t('settings.calculated', {
                  kcal: fmtNum(calc.goal_calories),
                  phase: t(`phase.${phase(body.current_weight, body.target_weight)}`).toLowerCase(),
                })}
              </p>
              <p className="mt-1 text-muted">{t('setup.goals.how', { bmr: fmtNum(calc.bmr), tdee: fmtNum(calc.tdee) })}</p>
              {differs && (
                <button type="button" onClick={useCalculated} className="mt-2 font-medium text-blueline hover:underline">
                  {t('settings.useCalculated')}
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {goalField('goal_calories', t('macro.calories'), 'kcal')}
              {goalField('goal_water_ml', t('settings.water'), 'ml')}
              {goalField('goal_protein', t('macro.protein'), 'g')}
              {goalField('goal_carbs', t('macro.carbs'), 'g')}
              {goalField('goal_fat', t('macro.fat'), 'g')}
            </div>
          </Panel>

          <HealthConnection />

          <Panel title={t('settings.gear')}>
            <p className="mb-3 text-sm text-muted">{t('settings.gearDesc')}</p>
            <a href={appUrl('coach', '/gear')} className={buttonClasses('line', 'sm')}>
              {t('settings.openGear')}
            </a>
          </Panel>

          <Panel title={t('settings.setup')}>
            <p className="mb-3 text-sm text-muted">{t('settings.setupDesc')}</p>
            <Button variant="line" size="sm" onClick={onRerunSetup}>
              {t('settings.rerun')}
            </Button>
          </Panel>
        </div>
      </div>
    </>
  )
}

function HealthConnection() {
  const { t } = useTranslation()
  const { profile, refreshProfile } = useSession()
  const { toast, confirm } = useUI()
  const [key, setKey] = useState(profile.health_api_key ?? '')
  const [busy, setBusy] = useState(false)
  const endpoint = `${window.location.origin}/api/health/ingest`

  const copy = (text: string) =>
    navigator.clipboard?.writeText(text).then(
      () => toast(t('settings.health.copied'), 'success'),
      () => toast(t('common.error'), 'error'),
    )

  const generate = async () => {
    setBusy(true)
    try {
      const data = await api.core.post<{ health_api_key: string }>('/api/health/key')
      setKey(data.health_api_key)
      refreshProfile()
      toast(t('settings.health.generated'), 'success')
    } catch (err) {
      console.error(err)
      toast(t('common.error'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const rotate = () =>
    key
      ? confirm(t('settings.health.rotateConfirm'), generate, { confirmLabel: t('settings.health.rotate') })
      : generate()

  return (
    <Panel title={t('settings.health.title')}>
      <p className="mb-4 text-sm text-muted">{t('settings.health.desc')}</p>
      <div className="space-y-3">
        <Field label={t('settings.health.endpoint')}>
          {(id) => (
            <div className="flex gap-2">
              <Input id={id} readOnly value={endpoint} className="text-sm" />
              <IconButton label={t('settings.health.copy')} onClick={() => copy(endpoint)} className="h-11 w-11 border-line">
                <Copy className="h-4 w-4" />
              </IconButton>
            </div>
          )}
        </Field>
        <Field label={t('settings.health.key')}>
          {(id) => (
            <div className="flex gap-2">
              <Input id={id} readOnly value={key || t('settings.health.noKey')} className="text-sm" />
              {key && (
                <IconButton label={t('settings.health.copy')} onClick={() => copy(key)} className="h-11 w-11 border-line">
                  <Copy className="h-4 w-4" />
                </IconButton>
              )}
            </div>
          )}
        </Field>
        <Button variant="line" size="sm" icon={<RefreshCw className="h-4 w-4" />} loading={busy} onClick={rotate}>
          {key ? t('settings.health.rotate') : t('settings.health.generate')}
        </Button>
      </div>
      <ol className="mt-5 list-inside list-decimal space-y-1.5 border-t border-line pt-4 text-sm text-muted">
        <li>{t('settings.health.step1')}</li>
        <li>{t('settings.health.step2')}</li>
        <li>{t('settings.health.step3')}</li>
        <li>{t('settings.health.step4')}</li>
      </ol>
    </Panel>
  )
}
