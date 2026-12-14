import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Lock } from 'lucide-react'
import { api } from '@shared/api'
import { cn } from '@shared/cn'
import { fmtNum } from '@shared/format'
import { Button, Empty, PageHeader, Rule, Spinner } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { invalidate, paths, useEquipment, useErrorText, useExercises, useMyEquipment } from '../lib/data'
import type { Equipment, Exercise } from '../lib/types'
import { GEAR_GROUPS, useVocab } from '../lib/vocab'

const BODYWEIGHT = 'bodyweight'

/** Same rule as the coach service: custom and no-gear exercises always count, else any owned item unlocks it. */
function available(e: Exercise, owned: Set<number>) {
  const eq = e.equipment ?? []
  return e.source === 'custom' || eq.length === 0 || eq.some((q) => owned.has(q.id))
}

export default function Gear() {
  const { t } = useTranslation()
  const v = useVocab()
  const { toast } = useUI()
  const errorText = useErrorText()
  const equipment = useEquipment()
  const mine = useMyEquipment()
  const all = useExercises(true)
  const [owned, setOwned] = useState<Set<number> | null>(null)
  const [saving, setSaving] = useState(false)

  const bodyweight = equipment.data?.find((e) => e.key === BODYWEIGHT)
  const savedSet = useMemo(() => {
    const s = new Set(mine.data?.equipment_ids ?? [])
    if (bodyweight) s.add(bodyweight.id)
    return s
  }, [mine.data, bodyweight])

  // Start from what the server has, and again after each save.
  useEffect(() => {
    if (mine.data) setOwned(new Set(savedSet))
  }, [savedSet, mine.data])

  const dirty = !!owned && (owned.size !== savedSet.size || [...owned].some((id) => !savedSet.has(id)))

  const groups = useMemo(() => {
    const list = (equipment.data ?? []).filter((e) => e.key !== BODYWEIGHT)
    const placed = new Set<string>()
    const out = GEAR_GROUPS.map((g) => {
      const items = g.members.map((k) => list.find((e) => e.key === k)).filter((e): e is Equipment => !!e)
      items.forEach((e) => placed.add(e.key))
      return { key: g.key, items }
    })
    const rest = list.filter((e) => !placed.has(e.key)).sort((a, b) => v.gear(a).localeCompare(v.gear(b)))
    if (rest.length) out.push({ key: 'other', items: rest })
    return out.filter((g) => g.items.length > 0)
  }, [equipment.data, v])

  // How many exercises each item appears in, and how many the current selection unlocks.
  const perItem = useMemo(() => {
    const m = new Map<number, number>()
    for (const e of all.data ?? []) for (const q of e.equipment ?? []) m.set(q.id, (m.get(q.id) ?? 0) + 1)
    return m
  }, [all.data])
  const unlocked = useMemo(
    () => (owned && all.data ? all.data.filter((e) => available(e, owned)).length : null),
    [owned, all.data],
  )

  const toggle = (id: number) =>
    setOwned((prev) => {
      if (!prev) return prev
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const save = async () => {
    if (!owned) return
    setSaving(true)
    try {
      await api.coach.put(paths.myEquipment, { equipment_ids: [...owned] })
      invalidate(paths.myEquipment, '/api/exercises')
      mine.reload()
      toast(t('gear.saved'), 'success')
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  const loading = (equipment.loading && !equipment.data) || (mine.loading && !mine.data)
  const failed = equipment.error || mine.error

  return (
    <>
      <PageHeader
        title={t('gear.title')}
        kicker={t('gear.kicker')}
        actions={
          <Button variant="goal" onClick={save} loading={saving} disabled={!dirty || saving}>
            {t('gear.save')}
          </Button>
        }
      />

      {loading ? (
        <Spinner />
      ) : failed || !owned ? (
        <Empty
          title={t('gear.loadErrorTitle')}
          action={
            <Button
              variant="line"
              onClick={() => {
                equipment.reload()
                mine.reload()
              }}
            >
              {t('library.retry')}
            </Button>
          }
        >
          {t('gear.loadErrorBody')}
        </Empty>
      ) : (
        <>
          <div className="mb-6 flex items-baseline justify-between gap-3 border-b border-line pb-3">
            <p className="text-[15px] text-muted">{t('gear.intro')}</p>
            <p className="shrink-0 text-right" aria-live="polite">
              <span className="num font-display text-3xl font-bold leading-none">
                {unlocked === null ? '–' : fmtNum(unlocked)}
              </span>
              <span className="block text-xs uppercase tracking-board text-muted">
                {t('gear.available', { count: unlocked ?? 0 })}
              </span>
            </p>
          </div>

          {bodyweight && (
            <ul className="mb-6">
              <GearRow
                label={v.gear(bodyweight)}
                count={perItem.get(bodyweight.id)}
                checked
                locked
                hint={t('gear.alwaysOn')}
              />
            </ul>
          )}

          <div className="space-y-6">
            {groups.map((g) => (
              <section key={g.key}>
                <Rule>{t(`gear.group.${g.key}`)}</Rule>
                <ul className="mt-2 grid gap-x-4 sm:grid-cols-2">
                  {g.items.map((e) => (
                    <GearRow
                      key={e.id}
                      label={v.gear(e)}
                      count={perItem.get(e.id)}
                      checked={owned.has(e.id)}
                      onToggle={() => toggle(e.id)}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>

          {dirty && (
            <div className="sticky bottom-20 mt-6 flex justify-end md:bottom-4">
              <Button variant="goal" size="lg" onClick={save} loading={saving} className="shadow-lift">
                {t('gear.save')}
              </Button>
            </div>
          )}
        </>
      )}
    </>
  )
}

function GearRow({
  label,
  count,
  checked,
  locked,
  hint,
  onToggle,
}: {
  label: string
  count?: number
  checked: boolean
  locked?: boolean
  hint?: string
  onToggle?: () => void
}) {
  const { t } = useTranslation()
  return (
    <li className="border-b border-line">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={locked}
        onClick={onToggle}
        className="flex min-h-12 w-full items-center gap-3 py-2 text-left disabled:cursor-default"
      >
        <span
          className={cn(
            'flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border transition-colors',
            checked ? 'border-ink bg-ink text-ice' : 'border-line bg-board text-transparent',
          )}
          aria-hidden
        >
          {locked ? <Lock className="h-3.5 w-3.5" /> : <Check className="h-4 w-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium">{label}</span>
          {hint && <span className="block text-xs text-muted">{hint}</span>}
        </span>
        {count !== undefined && (
          <span className="num shrink-0 text-sm text-muted">{t('gear.exercises', { count })}</span>
        )}
      </button>
    </li>
  )
}
