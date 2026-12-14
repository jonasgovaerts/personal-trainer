import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MinusCircle } from 'lucide-react'
import { fmtDate, fmtNum, parseDate } from '@shared/format'
import { Button, Group, IconButton, Row, Segmented, Sheet } from '@shared/ui'
import { sum, unitOf } from '../lib/calc'
import { MEALS, type Entry, type MealName, type PickedItem, type SavedMeal } from '../lib/types'
import { MacroLine } from './MacroLine'
import { FoodPicker } from './picker/FoodPicker'

/**
 * Log food to a meal. Items can go straight in ("Log Food") or onto a plate
 * first, so a mixed meal is logged in one go ("Log Plate").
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
  const [reviewing, setReviewing] = useState(false)
  const total = sum(plate)
  const mealName = t(`food.meal.${meal}`)

  const logPlate = async () => {
    setBusy(true)
    try {
      await onLogPlate()
    } finally {
      setBusy(false)
    }
  }

  const footer =
    plate.length > 0 && !reviewing ? (
      <Button variant="filled" size="lg" block onClick={logPlate} loading={busy}>
        {t('food.plate.logTo', { meal: mealName })}
      </Button>
    ) : undefined

  return (
    <Sheet open={open} onClose={onClose} title={t('food.logSheet.title')} footer={footer} wide>
      <Segmented
        className="flex w-full"
        label={t('food.field.meal')}
        value={meal}
        onChange={onMeal}
        options={MEALS.map((m) => ({ value: m, label: t(`food.meal.${m}`) }))}
      />
      {isToday ? (
        <div className="h-4" />
      ) : (
        <p className="mb-4 mt-2 px-4 text-center text-footnote text-label2">
          {t('food.logSheet.forDay', { date: fmtDate(parseDate(day), { weekday: 'long', day: 'numeric', month: 'long' }) })}
        </p>
      )}

      {plate.length > 0 && (
        <Group
          header={t('food.plate.title')}
          action={
            <Button variant="plain" size="sm" className="-mr-3 h-6" onClick={onClearPlate} disabled={busy}>
              {t('food.plate.clear')}
            </Button>
          }
          footer={
            <span className="num">
              {t('food.plate.summary', { count: plate.length, kcal: fmtNum(total.calories) })}
            </span>
          }
        >
          {plate.map((item, i) => (
            <Row
              key={i}
              title={item.name}
              subtitle={
                <MacroLine
                  amount={item.portion_grams > 0 ? `${fmtNum(item.portion_grams)} ${unitOf(item.type)}` : undefined}
                  protein={item.protein}
                  carbs={item.carbs}
                  fat={item.fat}
                />
              }
              value={fmtNum(item.calories)}
              accessory={
                <IconButton
                  label={t('food.plate.remove', { name: item.name })}
                  tone="red"
                  className="-mr-3"
                  onClick={() => onRemoveFromPlate(i)}
                >
                  <MinusCircle />
                </IconButton>
              }
            />
          ))}
        </Group>
      )}

      <FoodPicker
        meal={meal}
        history={history}
        saved={{ meals: savedMeals, onLog: onLogSaved, onClose }}
        onReviewing={setReviewing}
        actions={[
          { label: t('food.plate.add'), variant: 'tinted', onPick: onAddToPlate },
          { label: t('food.logSheet.log'), variant: 'filled', onPick: onLog },
        ]}
      />
    </Sheet>
  )
}
