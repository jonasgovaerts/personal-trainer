import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Droplet, Plus } from 'lucide-react'
import { fmtNum } from '@shared/format'
import { Button, Card, ProgressBar, Rings, Stat } from '@shared/ui'

const SIZES = [250, 500] as const

/**
 * Water tile: today's total against the goal, quick-add capsules, undo. On
 * desktop the tile stretches to the nutrition card, so a ring fills the room.
 */
export function WaterPanel({
  total,
  goal,
  canUndo,
  onAdd,
  onUndo,
}: {
  total: number
  goal: number
  canUndo: boolean
  onAdd: (ml: number) => Promise<void>
  onUndo: () => Promise<void>
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState<number | 'undo' | null>(null)

  const run = async (key: number | 'undo', fn: () => Promise<void>) => {
    setBusy(key)
    try {
      await fn()
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card
      title={t('food.water.title')}
      icon={<Droplet />}
      tone="teal"
      className="flex h-full flex-col"
      action={
        canUndo ? (
          <Button
            size="sm"
            variant="plain"
            className="-mr-2"
            loading={busy === 'undo'}
            disabled={busy !== null}
            onClick={() => run('undo', onUndo)}
          >
            {t('food.water.undo')}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-1 items-center gap-5">
        <Rings
          className="hidden lg:block"
          size={128}
          rings={[{ value: total, goal, tone: 'teal' }]}
          label={`${fmtNum(total)} ${t('food.water.of', { goal: fmtNum(goal) })}`}
        />
        <div className="min-w-0 flex-1">
          <Stat value={fmtNum(total)} unit={t('food.water.of', { goal: fmtNum(goal) })} />
          <ProgressBar value={total} goal={goal} tone="teal" className="mt-3 lg:hidden" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 pt-4">
        {SIZES.map((ml) => (
          <Button
            key={ml}
            variant="gray"
            icon={<Plus className="text-teal" strokeWidth={2.5} />}
            aria-label={t(ml === 250 ? 'food.water.addGlass' : 'food.water.addBottle', { ml })}
            loading={busy === ml}
            disabled={busy !== null}
            onClick={() => run(ml, () => onAdd(ml))}
          >
            <span className="num">
              {ml} {t('unit.ml')}
            </span>
          </Button>
        ))}
      </div>
    </Card>
  )
}
