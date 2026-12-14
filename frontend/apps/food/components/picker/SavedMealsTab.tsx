import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { BookMarked } from 'lucide-react'
import { Button, buttonClasses, Empty, Group, Row, Spinner } from '@shared/ui'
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
        icon={<BookMarked />}
        title={t('food.meals.emptyTitle')}
        action={
          <Link to="/meals" onClick={onClose} className={buttonClasses('tinted')}>
            {t('food.meals.build')}
          </Link>
        }
      >
        {t('food.saved.emptyBody')}
      </Empty>
    )
  }

  return (
    <Group
      className="mb-0"
      footer={
        <Link to="/meals" onClick={onClose} className="text-tint hover:underline">
          {t('food.saved.manage')}
        </Link>
      }
    >
      {meals.map((m) => {
        const base = m.servings > 0 ? m.servings : 1
        const per = sum(m.items)
        const raw = servings[m.id] ?? '1'
        const n = parseFloat(raw.replace(',', '.'))
        const ok = Number.isFinite(n) && n > 0
        return (
          <Row
            key={m.id}
            title={m.name}
            subtitle={
              <span className="num">
                {t('food.saved.perServing', {
                  kcal: fmtNum(per.calories / base),
                  protein: fmtNum(per.protein / base),
                  count: m.items.length,
                })}
              </span>
            }
            accessory={
              <span className="flex shrink-0 items-center gap-2">
                <label className="sr-only" htmlFor={`servings-${m.id}`}>
                  {t('food.review.servings')}
                </label>
                <span className="flex items-center rounded-md bg-fill pr-2">
                  <input
                    id={`servings-${m.id}`}
                    inputMode="decimal"
                    value={raw}
                    onChange={(e) => setServings((s) => ({ ...s, [m.id]: e.target.value }))}
                    className="num h-8 w-10 bg-transparent text-center text-body focus:outline-none"
                  />
                  <span className="text-subhead text-label2" aria-hidden>
                    ×
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="tinted"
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
              </span>
            }
          />
        )
      })}
    </Group>
  )
}
