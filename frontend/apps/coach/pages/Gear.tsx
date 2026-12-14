import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '@shared/api'
import { fmtNum } from '@shared/format'
import { Button, Card, Empty, Group, PageHeader, ProgressBar, Row, Spinner, Toggle } from '@shared/ui'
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

/**
 * Settings-style gear list. Each switch saves straight away, as iOS settings
 * do; saves run one after another so the last state always wins.
 */
export default function Gear() {
  const { t } = useTranslation()
  const v = useVocab()
  const { toast } = useUI()
  const errorText = useErrorText()
  const equipment = useEquipment()
  const mine = useMyEquipment()
  const all = useExercises(true)
  const [owned, setOwned] = useState<Set<number> | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const pending = useRef(0)

  const bodyweight = equipment.data?.find((e) => e.key === BODYWEIGHT)
  const savedSet = useMemo(() => {
    const s = new Set(mine.data?.equipment_ids ?? [])
    if (bodyweight) s.add(bodyweight.id)
    return s
  }, [mine.data, bodyweight])

  // Start from what the server has (not while our own saves are in flight).
  useEffect(() => {
    if (mine.data && pending.current === 0) setOwned(new Set(savedSet))
  }, [savedSet, mine.data])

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

  const persist = (next: Set<number>, prev: Set<number>) => {
    pending.current++
    queue.current = queue.current
      .then(() => api.coach.put(paths.myEquipment, { equipment_ids: [...next] }))
      .then(
        () => {
          invalidate(paths.myEquipment, '/api/exercises')
        },
        (err) => {
          toast(errorText(err, 'gear.saveError'), 'error')
          setOwned(prev)
        },
      )
      .finally(() => {
        pending.current--
        if (pending.current === 0) mine.reload()
      })
  }

  const toggle = (id: number, on: boolean) => {
    if (!owned) return
    const next = new Set(owned)
    if (on) next.add(id)
    else next.delete(id)
    setOwned(next)
    persist(next, owned)
  }

  const loading = (equipment.loading && !equipment.data) || (mine.loading && !mine.data && !owned)
  const failed = equipment.error || mine.error
  const total = all.data?.length ?? 0

  return (
    <>
      <PageHeader title={t('gear.title')} />

      {loading ? (
        <Spinner />
      ) : failed || !owned ? (
        <Empty
          title={t('gear.loadErrorTitle')}
          action={
            <Button
              variant="tinted"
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
        <div className="mx-auto max-w-2xl">
          <Card title={t('gear.availableTitle')} tone="gray" className="mb-7">
            <div className="flex items-baseline gap-1.5" aria-live="polite">
              <span className="num text-title1 font-bold">{unlocked === null ? '–' : fmtNum(unlocked)}</span>
              <span className="text-subhead font-semibold text-label2">
                {total ? t('gear.ofTotal', { total: fmtNum(total) }) : ''}
              </span>
            </div>
            {unlocked !== null && total > 0 && <ProgressBar value={unlocked} goal={total} tone="gray" className="mt-3" />}
          </Card>

          {bodyweight && (
            <Group footer={t('gear.footer')}>
              <Row
                title={v.gear(bodyweight)}
                subtitle={t('gear.alwaysOn')}
                accessory={<Toggle checked disabled onChange={() => undefined} label={v.gear(bodyweight)} />}
              />
            </Group>
          )}

          {groups.map((g) => (
            <Group key={g.key} header={t(`gear.group.${g.key}`)}>
              {g.items.map((e) => (
                <Row
                  key={e.id}
                  title={v.gear(e)}
                  subtitle={perItem.has(e.id) ? t('gear.exercises', { count: perItem.get(e.id), n: fmtNum(perItem.get(e.id) ?? 0) }) : undefined}
                  accessory={<Toggle checked={owned.has(e.id)} onChange={(on) => toggle(e.id, on)} label={v.gear(e)} />}
                />
              ))}
            </Group>
          ))}
        </div>
      )}
    </>
  )
}
