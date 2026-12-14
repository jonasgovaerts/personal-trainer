import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { fmtNum } from '@shared/format'
import { IconButton } from '@shared/ui'
import { unitOf } from '../lib/calc'
import { MacroLine } from './MacroLine'
import { MEALS, type Entry, type MealName } from '../lib/types'

/**
 * The day period by period, like a game program: breakfast, lunch, dinner,
 * snacks, each with its subtotal and entries.
 */
export function MealLog({
  day,
  entries,
  onAdd,
  onEdit,
  onDelete,
}: {
  day: string
  entries: Entry[]
  onAdd: (meal: MealName) => void
  onEdit: (e: Entry) => void
  onDelete: (e: Entry) => void
}) {
  const { t } = useTranslation()

  return (
    <div className="space-y-7">
      {MEALS.map((meal) => {
        const items = entries
          .filter((e) => e.meal === meal)
          .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
        const kcal = items.reduce((s, e) => s + e.calories, 0)
        const mealName = t(`food.meal.${meal}`)
        const headingId = `meal-${meal}`
        return (
          <section key={meal} aria-labelledby={headingId}>
            <div className="flex items-center gap-3 border-b-2 border-ink pb-1.5">
              <h2 id={headingId} className="font-display text-[22px] font-bold uppercase leading-none">
                {mealName}
              </h2>
              <span className="flex-1" />
              <span className="num text-xl font-semibold">
                {fmtNum(kcal)}
                <span className="ml-1 text-sm text-muted">{t('unit.kcal')}</span>
              </span>
              <IconButton label={t('food.log.addTo', { meal: mealName })} onClick={() => onAdd(meal)} className="-mr-1">
                <Plus className="h-5 w-5" />
              </IconButton>
            </div>

            {items.length === 0 ? (
              <p className="py-3 text-sm text-muted">
                {t('food.log.emptyMeal')}{' '}
                <button type="button" onClick={() => onAdd(meal)} className="font-medium text-blueline hover:underline">
                  {t('food.log.addMeal', { meal: mealName.toLowerCase() })}
                </button>
              </p>
            ) : (
              <ul className="divide-y divide-line">
                <AnimatePresence initial={false}>
                  {items.map((e) => (
                    <motion.li
                      key={`${day}-${e.id}`}
                      layout="position"
                      initial={{ opacity: 0, backgroundColor: 'rgb(var(--blueline) / 0.12)' }}
                      animate={{ opacity: 1, backgroundColor: 'rgb(var(--blueline) / 0)' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.4 }}
                      className="flex items-center gap-2 overflow-hidden py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-medium">{e.name}</p>
                        <MacroLine
                          as="p"
                          className="text-[13px] text-muted"
                          amount={e.portion_grams > 0 ? `${fmtNum(e.portion_grams)} ${unitOf(e.type)}` : undefined}
                          protein={e.protein}
                          carbs={e.carbs}
                          fat={e.fat}
                          fiber={e.fiber}
                        />
                      </div>
                      <span className="num w-14 shrink-0 text-right text-xl font-semibold">{fmtNum(e.calories)}</span>
                      <IconButton label={t('food.log.edit', { name: e.name })} onClick={() => onEdit(e)}>
                        <Pencil className="h-4 w-4" />
                      </IconButton>
                      <IconButton label={t('food.log.delete', { name: e.name })} tone="danger" onClick={() => onDelete(e)} className="-mr-1">
                        <Trash2 className="h-4 w-4" />
                      </IconButton>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}
