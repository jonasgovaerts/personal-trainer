import { useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft } from 'lucide-react'
import { Button, FieldRow, Group, Row, Segmented, Stat, type ButtonVariant } from '@shared/ui'
import { fmtNum } from '@shared/format'
import { num, r1, scale, unitOf } from '../../lib/calc'
import { MacroLine } from '../MacroLine'
import type { FoodKind, PickedItem } from '../../lib/types'
import { MACRO_FIELDS, type Candidate, type MacroField } from './candidate'

export type { Candidate } from './candidate'

type Fields = Record<MacroField, string>

const show = (n: number) => (n ? String(r1(n)) : '')

export interface ReviewAction {
  label: string
  variant: ButtonVariant
  onPick: (item: PickedItem) => void | Promise<void>
}

/** Check and correct the numbers, set the amount, then hand back the scaled item. */
export function Review({
  candidate,
  actions,
  onBack,
}: {
  candidate: Candidate
  actions: ReviewAction[]
  /** Omit when there is nothing to go back to (manual entry). */
  onBack?: () => void
}) {
  const { t } = useTranslation()
  const missing = candidate.missing ?? []
  const [name, setName] = useState(candidate.name)
  const [type, setType] = useState<FoodKind>(candidate.type)
  const [f, setF] = useState<Fields>(
    () =>
      Object.fromEntries(
        MACRO_FIELDS.map((k) => [k, missing.includes(k) ? '' : show(candidate[k])]),
      ) as Fields,
  )
  const per100 = candidate.basis === 'per100'
  const grams = candidate.servingGrams
  const [amount, setAmount] = useState(per100 ? String(grams ? Math.round(grams) : 100) : '1')
  const [busy, setBusy] = useState<number | null>(null)

  const unit = unitOf(type)
  const base = {
    calories: num(f.calories),
    protein: num(f.protein),
    carbs: num(f.carbs),
    fat: num(f.fat),
    fiber: num(f.fiber),
  }
  const qty = num(amount)
  const factor = per100 ? qty / 100 : qty
  const result = scale(base, factor)
  const valid = name.trim() !== '' && qty > 0 && f.calories.trim() !== ''

  const pick = async (i: number) => {
    if (!valid) return
    const item: PickedItem = {
      barcode: candidate.barcode,
      name: name.trim(),
      type,
      portion_grams: per100 ? qty : grams ? r1(grams * qty) : 0,
      ...result,
    }
    setBusy(i)
    try {
      await actions[i].onPick(item)
    } catch {
      // The action reported the failure itself; keep the form as it is.
    } finally {
      setBusy(null)
    }
  }

  const set = (k: keyof Fields) => (e: ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  // Fields a label photo couldn't read stay empty with a tinted prompt, so they
  // stand out and are one tap away.
  const numberRow = (k: keyof Fields, label: string, unitLabel: string) => {
    const ask = missing.includes(k) && f[k] === ''
    return (
      <FieldRow label={label} unit={unitLabel}>
        {(id, cls) => (
          <input
            id={id}
            inputMode="decimal"
            value={f[k]}
            onChange={set(k)}
            placeholder={ask ? t('food.review.fillIn') : '0'}
            className={`num ${cls} ${ask ? 'placeholder:text-tint' : ''}`}
          />
        )}
      </FieldRow>
    )
  }

  const names = missing.map((k) => t(`food.review.field.${k}`))
  const missingNote =
    names.length > 0
      ? t('food.review.missing', {
          count: names.length,
          fields:
            names.length === 1
              ? names[0]
              : `${names.slice(0, -1).join(', ')} ${t('food.review.and')} ${names[names.length - 1]}`,
        })
      : null
  // What still needs doing beats the general hint.
  const valuesFooter = missingNote ?? candidate.note

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        pick(actions.length - 1)
      }}
    >
      {onBack && (
        <Button variant="plain" size="sm" onClick={onBack} icon={<ChevronLeft strokeWidth={2.5} />} className="-ml-3 mb-3 pl-1.5">
          {t('food.review.back')}
        </Button>
      )}

      {candidate.image && (
        <div className="mb-4 flex justify-center">
          <img src={candidate.image} alt="" className="h-24 w-24 rounded-xl bg-card object-cover" />
        </div>
      )}

      <Group footer={candidate.brand || undefined}>
        <FieldRow label={t('food.field.name')}>
          {(id, cls) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} required className={cls} />}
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

      <Group
        header={
          per100
            ? t('food.review.per100', { unit })
            : grams
              ? t('food.review.perPortionOf', { n: Math.round(grams), unit })
              : t('food.review.perPortion')
        }
        footer={valuesFooter}
      >
        {numberRow('calories', t('macro.calories'), t('unit.kcal'))}
        {numberRow('protein', t('macro.protein'), t('unit.g'))}
        {numberRow('carbs', t('macro.carbs'), t('unit.g'))}
        {numberRow('fat', t('macro.fat'), t('unit.g'))}
        {numberRow('fiber', t('food.macro.fiber'), t('unit.g'))}
      </Group>

      <Group>
        <FieldRow
          label={per100 ? t(type === 'drink' ? 'food.review.howMuchDrink' : 'food.review.howMuchEat') : t('food.review.servings')}
          unit={per100 ? unit : '×'}
        >
          {(id, cls) => (
            <input
              id={id}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`num ${cls} font-semibold`}
            />
          )}
        </FieldRow>
      </Group>

      <div className="mb-5 flex items-end justify-between gap-4 rounded-xl bg-card p-4">
        <Stat label={t('food.review.youLog')} value={fmtNum(result.calories)} unit={t('unit.kcal')} tone="move" />
        <MacroLine as="div" className="justify-end pb-1 text-subhead" protein={result.protein} carbs={result.carbs} fat={result.fat} />
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row-reverse">
        {[...actions.keys()].reverse().map((i) => {
          const a = actions[i]
          const main = i === actions.length - 1
          return (
            <Button
              key={a.label}
              type={main ? 'submit' : 'button'}
              variant={a.variant}
              size="lg"
              className="sm:flex-1"
              disabled={!valid || (busy !== null && busy !== i)}
              loading={busy === i}
              onClick={main ? undefined : () => pick(i)}
            >
              {a.label}
            </Button>
          )
        })}
      </div>
    </form>
  )
}
