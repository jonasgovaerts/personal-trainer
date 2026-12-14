import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { fmtNum } from '@shared/format'
import { Group, Row } from '@shared/ui'
import { unitOf } from '../lib/calc'
import { MacroLine } from './MacroLine'
import { MEALS, type Entry, type MealName } from '../lib/types'

/**
 * The day meal by meal: one inset group per meal with its kcal on the header
 * line, a row per entry (tap to edit) and an "Add Food" row at the end.
 */
export function MealLog({
  entries,
  onAdd,
  onEdit,
}: {
  entries: Entry[]
  onAdd: (meal: MealName) => void
  onEdit: (e: Entry) => void
}) {
  const { t } = useTranslation()

  return (
    <div className="grid items-start gap-x-5 lg:grid-cols-2">
      {MEALS.map((meal) => {
        const items = entries
          .filter((e) => e.meal === meal)
          .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
        const kcal = items.reduce((s, e) => s + e.calories, 0)
        const mealName = t(`food.meal.${meal}`)
        return (
          <Group
            key={meal}
            header={<span className="text-title3 font-bold text-label">{mealName}</span>}
            action={
              <span className="num pb-0.5 text-subhead text-label2">
                {fmtNum(kcal)} {t('unit.kcal')}
              </span>
            }
          >
            {items.map((e) => (
              <Row
                key={e.id}
                title={e.name}
                subtitle={
                  <MacroLine
                    amount={e.portion_grams > 0 ? `${fmtNum(e.portion_grams)} ${unitOf(e.type)}` : undefined}
                    protein={e.protein}
                    carbs={e.carbs}
                    fat={e.fat}
                    fiber={e.fiber}
                  />
                }
                value={fmtNum(e.calories)}
                chevron
                onClick={() => onEdit(e)}
              />
            ))}
            <Row
              title={
                <span className="inline-flex items-center gap-2 font-medium">
                  <Plus className="h-5 w-5" strokeWidth={2.25} aria-hidden />
                  <span aria-hidden>{t('food.log.addFood')}</span>
                  <span className="sr-only">{t('food.log.addTo', { meal: mealName })}</span>
                </span>
              }
              onClick={() => onAdd(meal)}
            />
          </Group>
        )
      })}
    </div>
  )
}
