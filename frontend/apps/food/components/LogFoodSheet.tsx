import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { fmtDate, fmtNum, parseDate } from '@shared/format'
import { Button, IconButton, Segmented, Sheet } from '@shared/ui'
import { sum, unitOf } from '../lib/calc'
import { MEALS, type Entry, type MealName, type PickedItem, type SavedMeal } from '../lib/types'
import { FoodPicker } from './picker/FoodPicker'

/**
 * Log food to a meal. Items can go straight in ("Log food") or onto a plate
 * first, so a mixed meal is logged in one go ("Log plate").
 */
export function LogFoodSheet({
  open,
  onClose,
  day,
  isToday,
  meal,
  onMeal,
  plate,
  onAddToPlate,
  onRemoveFromPlate,
  onClearPlate,
  onLogPlate,
  onLog,
  savedMeals,
  onLogSaved,
  history,
}: {
  open: boolean
  onClose: () => void
  day: string
  isToday: boolean
  meal: MealName
  onMeal: (m: MealName) => void
  plate: PickedItem[]
  onAddToPlate: (item: PickedItem) => void
  onRemoveFromPlate: (index: number) => void
  onClearPlate: () => void
  onLogPlate: () => Promise<void>
  onLog: (item: PickedItem) => Promise<void>
  savedMeals: SavedMeal[] | null
  onLogSaved: (m: SavedMeal, servings: number) => Promise<void>
  history: Entry[]
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const total = sum(plate)

  const logPlate = async () => {
    setBusy(true)
    try {
      await onLogPlate()
    } finally {
      setBusy(false)
    }
  }

  const footer =
    plate.length > 0 ? (
      <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 text-sm text-muted">
          <span className="num text-xl font-bold text-ink">{fmtNum(total.calories)}</span> {t('unit.kcal')}
          <span className="ml-3">{t('food.plate.count', { count: plate.length })}</span>
        </p>
        <Button variant="ghost" onClick={onClearPlate} disabled={busy}>
          {t('food.plate.clear')}
        </Button>
        <Button variant="primary" onClick={logPlate} loading={busy}>
          {t('food.plate.log')}
        </Button>
      </div>
    ) : undefined

  return (
    <Sheet open={open} onClose={onClose} title={t('food.logSheet.title')} footer={footer} wide>
      <div className="mb-4 space-y-2">
        <Segmented
          className="flex w-full [&>button]:flex-1"
          size="sm"
          value={meal}
          onChange={onMeal}
          options={MEALS.map((m) => ({ value: m, label: t(`food.meal.${m}`) }))}
        />
        {!isToday && (
          <p className="border-l-2 border-blueline pl-2 text-sm text-muted">
            {t('food.logSheet.forDay', { date: fmtDate(parseDate(day), { weekday: 'long', day: 'numeric', month: 'long' }) })}
          </p>
        )}
      </div>

      {plate.length > 0 && (
        <section aria-labelledby="plate-heading" className="mb-5 border border-line bg-ice/60 p-3">
          <h3 id="plate-heading" className="mb-1 font-display text-base font-bold uppercase">
            {t('food.plate.title', { meal: t(`food.meal.${meal}`).toLowerCase() })}
          </h3>
          <ul className="divide-y divide-line">
            {plate.map((item, i) => (
              <li key={i} className="flex items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1 truncate text-sm">
                  {item.name}
                  {item.portion_grams > 0 && (
                    <span className="num ml-2 text-muted">
                      {fmtNum(item.portion_grams)} {unitOf(item.type)}
                    </span>
                  )}
                </span>
                <span className="num text-base font-semibold">{fmtNum(item.calories)}</span>
                <IconButton label={t('food.plate.remove', { name: item.name })} onClick={() => onRemoveFromPlate(i)} className="-mr-1">
                  <X className="h-4 w-4" />
                </IconButton>
              </li>
            ))}
          </ul>
        </section>
      )}

      <FoodPicker
        meal={meal}
        history={history}
        saved={{ meals: savedMeals, onLog: onLogSaved, onClose }}
        actions={[
          { label: t('food.plate.add'), variant: 'line', onPick: onAddToPlate },
          { label: t('food.logSheet.log'), variant: 'goal', onPick: onLog },
        ]}
      />
    </Sheet>
  )
}
