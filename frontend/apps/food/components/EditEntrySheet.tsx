import { useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Field, Input, Segmented, Select, Sheet } from '@shared/ui'
import { num, r1, unitOf } from '../lib/calc'
import { MEALS, type Entry, type EntryInput, type FoodKind, type MealName } from '../lib/types'

type Fields = Record<'name' | 'calories' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'portion', string>

const str = (n: number) => (n ? String(r1(n)) : '')

/**
 * Fix a logged entry. Changing the portion scales every value from the
 * original entry, so "I had 150 g, not 100 g" is one edit.
 */
export function EditEntrySheet({
  entry,
  onClose,
  onSave,
}: {
  entry: Entry | null
  onClose: () => void
  onSave: (id: number, body: EntryInput) => Promise<void>
}) {
  const { t } = useTranslation()
  return (
    <Sheet open={!!entry} onClose={onClose} title={t('food.edit.title')}>
      {entry && <EditForm key={entry.id} entry={entry} onClose={onClose} onSave={onSave} />}
    </Sheet>
  )
}

function EditForm({
  entry,
  onClose,
  onSave,
}: {
  entry: Entry
  onClose: () => void
  onSave: (id: number, body: EntryInput) => Promise<void>
}) {
  const { t } = useTranslation()
  const [type, setType] = useState<FoodKind>(entry.type)
  const [meal, setMeal] = useState<MealName>(entry.meal)
  const [f, setF] = useState<Fields>({
    name: entry.name,
    calories: String(entry.calories || ''),
    protein: str(entry.protein),
    carbs: str(entry.carbs),
    fat: str(entry.fat),
    fiber: str(entry.fiber),
    portion: str(entry.portion_grams),
  })
  const [busy, setBusy] = useState(false)

  const set = (k: keyof Fields) => (e: ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  const setPortion = (e: ChangeEvent<HTMLInputElement>) => {
    const portion = e.target.value
    const was = entry.portion_grams
    const now = num(portion)
    if (was > 0 && now > 0) {
      const k = now / was
      setF({
        ...f,
        portion,
        calories: String(Math.round(entry.calories * k)),
        protein: str(entry.protein * k),
        carbs: str(entry.carbs * k),
        fat: str(entry.fat * k),
        fiber: str(entry.fiber * k),
      })
    } else {
      setF({ ...f, portion })
    }
  }

  const valid = f.name.trim() !== '' && f.calories.trim() !== ''

  const submit = async () => {
    if (!valid) return
    setBusy(true)
    try {
      await onSave(entry.id, {
        barcode: entry.barcode,
        name: f.name.trim(),
        calories: Math.round(num(f.calories)),
        protein: num(f.protein),
        carbs: num(f.carbs),
        fat: num(f.fat),
        fiber: num(f.fiber),
        portion_grams: num(f.portion),
        type,
        meal,
        timestamp: entry.timestamp,
      })
      onClose()
    } catch {
      // onSave already told the user; keep the form open.
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <Field label={t('food.field.name')}>
        {(id) => <Input id={id} value={f.name} onChange={set('name')} required />}
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label={t('food.field.meal')}>
          {(id) => (
            <Select id={id} value={meal} onChange={(e) => setMeal(e.target.value as MealName)}>
              {MEALS.map((m) => (
                <option key={m} value={m}>
                  {t(`food.meal.${m}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('food.field.kind')}>
          {() => (
            <Segmented
              className="h-11 w-full [&>button]:h-full [&>button]:flex-1"
              value={type}
              onChange={setType}
              options={[
                { value: 'food', label: t('food.kind.food') },
                { value: 'drink', label: t('food.kind.drink') },
              ]}
            />
          )}
        </Field>
      </div>

      <Field label={t('food.field.portion')} unit={unitOf(type)} hint={entry.portion_grams > 0 ? t('food.edit.scaleHint') : undefined}>
        {(id) => <Input id={id} inputMode="decimal" value={f.portion} onChange={setPortion} className="num w-40" />}
      </Field>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Field label={t('macro.calories')} unit={t('unit.kcal')} className="col-span-2 sm:col-span-1">
          {(id) => <Input id={id} inputMode="decimal" value={f.calories} onChange={set('calories')} placeholder="0" />}
        </Field>
        <Field label={t('macro.protein')} unit="g">
          {(id) => <Input id={id} inputMode="decimal" value={f.protein} onChange={set('protein')} placeholder="0" />}
        </Field>
        <Field label={t('macro.carbs')} unit="g">
          {(id) => <Input id={id} inputMode="decimal" value={f.carbs} onChange={set('carbs')} placeholder="0" />}
        </Field>
        <Field label={t('macro.fat')} unit="g">
          {(id) => <Input id={id} inputMode="decimal" value={f.fat} onChange={set('fat')} placeholder="0" />}
        </Field>
        <Field label={t('food.macro.fiber')} unit="g">
          {(id) => <Input id={id} inputMode="decimal" value={f.fiber} onChange={set('fiber')} placeholder="0" />}
        </Field>
      </div>

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" variant="primary" loading={busy} disabled={!valid}>
          {t('food.edit.save')}
        </Button>
      </div>
    </form>
  )
}
