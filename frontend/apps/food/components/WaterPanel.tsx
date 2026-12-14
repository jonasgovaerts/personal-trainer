import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Undo2 } from 'lucide-react'
import { fmtNum } from '@shared/format'
import { Button, Meter, Panel } from '@shared/ui'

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
    <Panel
      title={t('food.water.title')}
      action={
        canUndo && (
          <Button
            size="sm"
            variant="ghost"
            icon={<Undo2 className="h-3.5 w-3.5" />}
            loading={busy === 'undo'}
            disabled={busy !== null}
            onClick={() => run('undo', onUndo)}
          >
            {t('food.water.undo')}
          </Button>
        )
      }
    >
      <p className="num mb-2 text-[34px] font-bold leading-none">
        {fmtNum(total)}
        <span className="text-xl font-semibold text-muted">
          {' '}
          / {fmtNum(goal)} {t('unit.ml')}
        </span>
      </p>
      <Meter value={total} goal={goal} tone="blueline" />
      <div className="mt-4 grid grid-cols-2 gap-2">
        {[
          [250, t('food.water.glass')],
          [500, t('food.water.bottle')],
        ].map(([ml, label]) => (
          <Button
            key={ml}
            variant="line"
            icon={<Plus className="h-4 w-4" />}
            loading={busy === ml}
            disabled={busy !== null}
            onClick={() => run(ml as number, () => onAdd(ml as number))}
          >
            <span className="num">
              {ml} {t('unit.ml')}
            </span>
            <span className="font-medium normal-case tracking-normal text-muted">{label}</span>
          </Button>
        ))}
      </div>
    </Panel>
  )
}
