import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Copy, Dumbbell, Heart, KeyRound, Link2, RotateCcw } from 'lucide-react'
import { api, appUrl, ApiError } from '@shared/api'
import { fmtNum } from '@shared/format'
import { useSession } from '@shared/session'
import { Button, FieldRow, Group, IconButton, IconTile, PageHeader, Row } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { bodyFrom, draftFrom, ProfileForm, type ProfileDraft } from '../components/ProfileForm'
import { ageFrom, calculateGoals, phase } from '../lib/goals'

type GoalKey = 'goal_calories' | 'goal_protein' | 'goal_carbs' | 'goal_fat' | 'goal_water_ml'

export default function Settings({ onRerunSetup }: { onRerunSetup: () => void }) {
  const { t } = useTranslation()
  const { profile, refreshProfile } = useSession()
  const { toast } = useUI()
  const initialGoals = () => ({
    goal_calories: String(profile.goal_calories || ''),
    goal_protein: String(profile.goal_protein || ''),
    goal_carbs: String(profile.goal_carbs || ''),
    goal_fat: String(profile.goal_fat || ''),
    goal_water_ml: String(profile.goal_water_ml || 2500),
  })
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFrom(profile))
  const [goals, setGoals] = useState<Record<GoalKey, string>>(initialGoals)
  const [saving, setSaving] = useState(false)
  // After a save, take the stored profile back as the form state (rounded goals etc.).
  const resync = useRef(false)
  useEffect(() => {
    if (!resync.current) return
    resync.current = false
    setDraft(draftFrom(profile))
    setGoals(initialGoals())
  }, [profile])

  const body = bodyFrom(draft)
  const calc = calculateGoals(body)
  const differs =
    Number(goals.goal_calories) !== calc.goal_calories ||
    Number(goals.goal_protein) !== calc.goal_protein ||
    Number(goals.goal_carbs) !== calc.goal_carbs ||
    Number(goals.goal_fat) !== calc.goal_fat

  const dirty =
    JSON.stringify(draft) !== JSON.stringify(draftFrom(profile)) || JSON.stringify(goals) !== JSON.stringify(initialGoals())

  const useCalculated = () =>
    setGoals((g) => ({
      ...g,
      goal_calories: String(calc.goal_calories),
      goal_protein: String(calc.goal_protein),
      goal_carbs: String(calc.goal_carbs),
      goal_fat: String(calc.goal_fat),
    }))

  const revert = () => {
    setDraft(draftFrom(profile))
    setGoals(initialGoals())
  }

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
      resync.current = true
      await refreshProfile()
      toast(t('settings.saved'), 'success')
    } catch (err) {
      console.error(err)
      toast(err instanceof ApiError ? err.message : t('common.error'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const goalRow = (k: GoalKey, label: string, unit: string) => (
    <FieldRow key={k} label={label} unit={unit}>
      {(id, cls) => (
        <input
          id={id}
          type="number"
          inputMode="numeric"
          placeholder="0"
          value={goals[k]}
          onChange={(e) => setGoals((g) => ({ ...g, [k]: e.target.value }))}
          className={`${cls} num`}
        />
      )}
    </FieldRow>
  )

  const name = profile.name || profile.username
  const age = profile.birth_date ? ageFrom(profile.birth_date) : 0

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t('settings.title')} />

      {/* The "Apple Account" row at the top of Settings. */}
      <Group>
        <div className="flex items-center gap-4 px-4 py-3">
          <span
            className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#A5A5AB] to-[#86868C] text-title2 font-semibold text-white"
            aria-hidden
          >
            {initialsOf(name)}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-title3 font-semibold">{name}</span>
            <span className="block truncate text-subhead text-label2">
              {[t(`position.${profile.hockey_position}`, { defaultValue: profile.hockey_position }), age > 0 && t('settings.age', { count: age })]
                .filter(Boolean)
                .join(', ')}
            </span>
          </span>
        </div>
      </Group>

      <ProfileForm
        value={draft}
        onChange={setDraft}
        headers
        footers={{
          body: t('settings.bodyFooter', { phase: t(`phase.${phase(body.current_weight, body.target_weight)}`).toLowerCase() }),
        }}
      />

      <Group
        header={t('settings.goals')}
        footer={
          <>
            {t('settings.calculated', {
              kcal: fmtNum(calc.goal_calories),
              phase: t(`phase.${phase(body.current_weight, body.target_weight)}`).toLowerCase(),
            })}{' '}
            {t('setup.goals.how', { bmr: fmtNum(calc.bmr), tdee: fmtNum(calc.tdee) })}
          </>
        }
      >
        {goalRow('goal_calories', t('macro.calories'), 'kcal')}
        {goalRow('goal_protein', t('macro.protein'), 'g')}
        {goalRow('goal_carbs', t('macro.carbs'), 'g')}
        {goalRow('goal_fat', t('macro.fat'), 'g')}
        {goalRow('goal_water_ml', t('settings.water'), 'ml')}
        {differs && <Row title={t('settings.useCalculated')} onClick={useCalculated} />}
      </Group>

      <HealthConnection />

      <Group>
        <Row
          href={appUrl('coach', '/gear')}
          icon={
            <IconTile tone="orange">
              <Dumbbell />
            </IconTile>
          }
          title={t('settings.gear')}
          value={t('app.coach')}
        />
        <Row
          onClick={onRerunSetup}
          icon={
            <IconTile tone="gray">
              <RotateCcw />
            </IconTile>
          }
          title={t('settings.rerun')}
          chevron
        />
      </Group>
      <p className="-mt-5 mb-7 px-4 text-footnote text-label2">{t('settings.gearDesc')}</p>

      {/* Save bar: appears once something changed, floats above the tab bar. */}
      <AnimatePresence>
        {dirty && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.2 }}
            className="sticky bottom-[88px] z-20 flex justify-center md:bottom-6"
          >
            <div className="material-bar flex items-center gap-1 rounded-full p-1.5 shadow-float ring-[0.5px] ring-black/5 dark:ring-white/10">
              <Button variant="plain" onClick={revert} disabled={saving}>
                {t('settings.revert')}
              </Button>
              <Button onClick={save} loading={saving}>
                {t('settings.save')}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function initialsOf(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || '?'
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
    <>
      <Group header={t('settings.health.title')}>
        <Row
          icon={
            <IconTile tone="red">
              <Heart fill="currentColor" />
            </IconTile>
          }
          title={t('settings.health.status')}
          value={key ? t('settings.health.on') : t('settings.health.off')}
        />
        <Row
          icon={
            <IconTile tone="gray">
              <Link2 />
            </IconTile>
          }
          title={t('settings.health.endpoint')}
          subtitle={<span className="break-all">{endpoint}</span>}
          accessory={
            <IconButton label={t('settings.health.copyEndpoint')} className="-mr-2" onClick={() => copy(endpoint)}>
              <Copy />
            </IconButton>
          }
        />
        <Row
          icon={
            <IconTile tone="gray">
              <KeyRound />
            </IconTile>
          }
          title={t('settings.health.key')}
          subtitle={<span className="break-all font-mono text-footnote">{key || t('settings.health.noKey')}</span>}
          accessory={
            key ? (
              <IconButton label={t('settings.health.copyKey')} className="-mr-2" onClick={() => copy(key)}>
                <Copy />
              </IconButton>
            ) : undefined
          }
        />
        <Row title={busy ? t('settings.health.working') : key ? t('settings.health.rotate') : t('settings.health.generate')} onClick={busy ? undefined : rotate} />
      </Group>
      <div className="-mt-5 mb-7 px-4 text-footnote text-label2">
        <p className="mt-1.5">{t('settings.health.desc')}</p>
        <ol className="mt-1.5 list-decimal space-y-0.5 pl-4">
          <li>{t('settings.health.step1')}</li>
          <li>{t('settings.health.step2')}</li>
          <li>{t('settings.health.step3')}</li>
          <li>{t('settings.health.step4')}</li>
        </ol>
      </div>
    </>
  )
}
