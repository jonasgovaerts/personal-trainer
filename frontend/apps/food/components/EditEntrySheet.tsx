import { useEffect, useId, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, FieldRow, Group, Row, Segmented, Sheet } from '@shared/ui'
import { num, r1, unitOf } from '../lib/calc'
import { MEALS, type Entry, type EntryInput, type FoodKind, type MealName } from '../lib/types'

type Fields = Record<'name' | 'calories' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'portion', string>

const str = (n: number) => (n ? String(r1(n)) : '')

/**
 * Fix a logged entry. Changing the portion scales every value from the
 * original entry, so "I had 150 g, not 100 g" is one edit. Delete lives at
 * the bottom, as in Contacts and Calendar.
 */
export function EditEntrySheet({
  entry,
  onClose,
  onSave,
  onDelete,
}: {
  entry: Entry | null
  onClose: () => void
  onSave: (id: number, body: EntryInput) => Promise<void>
  onDelete: (e: Entry) => void
}) {
  const { t } = useTranslation()
  const formId = useId()
  const [state, setState] = useState<{ busy: boolean; valid: boolean }>({ busy: false, valid: true })
  return (
    <Sheet
      open={!!entry}
      onClose={onClose}
      title={t('food.edit.title')}
      trailing={
        <Button type="submit" form={formId} variant="plain" loading={state.busy} disabled={!state.valid}>
          {t('common.save')}
        </Button>
      }
    >
      {entry && (
        <EditForm
          key={entry.id}
          id={formId}
          entry={entry}
          onClose={onClose}
          onSave={onSave}
          onDelete={() => onDelete(entry)}
          onState={setState}
        />
      )}
    </Sheet>
  )
}

function EditForm({
  id,
  entry,
  onClose,
  onSave,
  onDelete,
  onState,
}: {
  id: string
  entry: Entry
  onClose: () => void
  onSave: (id: number, body: EntryInput) => Promise<void>
  onDelete: () => void
  onState: (s: { busy: boolean; valid: boolean }) => void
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

  const valid = f.name.trim() !== '' && f.calories.trim() !== ''
  useEffect(() => onState({ busy: false, valid }), [])
  const update = (next: Fields) => {
    setF(next)
    onState({ busy: false, valid: next.name.trim() !== '' && next.calories.trim() !== '' })
  }

  const set = (k: keyof Fields) => (e: ChangeEvent<HTMLInputElement>) => update({ ...f, [k]: e.target.value })

  const setPortion = (e: ChangeEvent<HTMLInputElement>) => {
    const portion = e.target.value
    const was = entry.portion_grams
    const now = num(portion)
    if (was > 0 && now > 0) {
      const k = now / was
      update({
        ...f,
        portion,
        calories: String(Math.round(entry.calories * k)),
        protein: str(entry.protein * k),
        carbs: str(entry.carbs * k),
        fat: str(entry.fat * k),
        fiber: str(entry.fiber * k),
      })
    } else {
      update({ ...f, portion })
    }
  }

  const submit = async () => {
    if (!valid) return
    onState({ busy: true, valid })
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
      onState({ busy: false, valid })
      onClose()
    } catch {
      // onSave already told the user; keep the form open.
      onState({ busy: false, valid })
    }
  }

  const numberRow = (k: keyof Fields, label: string, unit: string) => (
    <FieldRow label={label} unit={unit}>
      {(fid, cls) => <input id={fid} inputMode="decimal" value={f[k]} onChange={set(k)} placeholder="0" className={`num ${cls}`} />}
    </FieldRow>
  )

  return (
    <form
      id={id}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <Group>
        <FieldRow label={t('food.field.name')}>
          {(fid, cls) => <input id={fid} value={f.name} onChange={set('name')} required className={cls} />}
        </FieldRow>
        <FieldRow label={t('food.field.meal')}>
          {(fid, cls) => (
            <select id={fid} value={meal} onChange={(e) => setMeal(e.target.value as MealName)} className={`${cls} cursor-pointer`}>
              {MEALS.map((m) => (
                <option key={m} value={m}>
                  {t(`food.meal.${m}`)}
                </option>
              ))}
            </select>
          )}
        </FieldRow>
        <Row
          title={t('food.field.kind')}
          accessory={
            <Segmented
              size="sm"
              label={t('food.field.kind')}
              value={type}
              onChange={setType}
              options={[
                { value: 'food', label: t('food.kind.food') },
                { value: 'drink', label: t('food.kind.drink') },
              ]}
            />
          }
        />
      </Group>

      <Group footer={entry.portion_grams > 0 ? t('food.edit.scaleHint') : undefined}>
        <FieldRow label={t('food.field.portion')} unit={unitOf(type)}>
          {(fid, cls) => <input id={fid} inputMode="decimal" value={f.portion} onChange={setPortion} placeholder="0" className={`num ${cls}`} />}
        </FieldRow>
      </Group>

      <Group header={t('food.edit.nutrition')}>
        {numberRow('calories', t('macro.calories'), t('unit.kcal'))}
        {numberRow('protein', t('macro.protein'), t('unit.g'))}
        {numberRow('carbs', t('macro.carbs'), t('unit.g'))}
        {numberRow('fat', t('macro.fat'), t('unit.g'))}
        {numberRow('fiber', t('food.macro.fiber'), t('unit.g'))}
      </Group>

      <Group className="mb-0">
        <Row title={t('food.edit.delete')} destructive center onClick={onDelete} />
      </Group>
    </form>
  )
}
