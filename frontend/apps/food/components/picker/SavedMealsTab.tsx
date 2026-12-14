import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Button, Empty, Input, Spinner } from '@shared/ui'
import { fmtNum } from '@shared/format'
import { sum } from '../../lib/calc'
import type { SavedMeal } from '../../lib/types'

/** Log a saved meal in one go, scaled to the number of servings eaten. */
export function SavedMealsTab({
  meals,
  onLog,
  onClose,
}: {
  meals: SavedMeal[] | null
  onLog: (meal: SavedMeal, servings: number) => Promise<void>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [servings, setServings] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState<number | null>(null)

  if (!meals) return <Spinner />
  if (meals.length === 0) {
    return (
      <Empty
        title={t('food.meals.emptyTitle')}
        action={
          <Link to="/meals" onClick={onClose} className="font-display font-semibold uppercase tracking-board text-blueline hover:underline">
            {t('food.meals.build')}
          </Link>
        }
      >
        {t('food.saved.emptyBody')}
      </Empty>
    )
  }

  return (
    <div>
      <ul className="divide-y divide-line border-y border-line">
        {meals.map((m) => {
          const base = m.servings > 0 ? m.servings : 1
          const per = sum(m.items)
          const raw = servings[m.id] ?? '1'
          const n = parseFloat(raw.replace(',', '.'))
          const ok = Number.isFinite(n) && n > 0
          return (
            <li key={m.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium">{m.name}</p>
                <p className="num text-xs text-muted">
                  {t('food.saved.perServing', {
                    kcal: fmtNum(per.calories / base),
                    protein: fmtNum(per.protein / base),
                    count: m.items.length,
                  })}
                </p>
              </div>
              <label className="sr-only" htmlFor={`servings-${m.id}`}>
                {t('food.review.servings')}
              </label>
              <Input
                id={`servings-${m.id}`}
                inputMode="decimal"
                value={raw}
                onChange={(e) => setServings((s) => ({ ...s, [m.id]: e.target.value }))}
                className="num h-9 w-16 text-center"
              />
              <span className="-ml-1 text-sm text-muted" aria-hidden>
                ×
              </span>
              <Button
                size="sm"
                variant="primary"
                disabled={!ok || (busy !== null && busy !== m.id)}
                loading={busy === m.id}
                onClick={async () => {
                  setBusy(m.id)
                  try {
                    await onLog(m, n)
                  } finally {
                    setBusy(null)
                  }
                }}
              >
                {t('food.saved.log')}
              </Button>
            </li>
          )
        })}
      </ul>
      <Link to="/meals" onClick={onClose} className="mt-3 inline-block text-sm font-medium text-blueline hover:underline">
        {t('food.saved.manage')}
      </Link>
    </div>
  )
}
