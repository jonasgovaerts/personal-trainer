import { useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft } from 'lucide-react'
import { Button, FieldRow, Group, Row, Segmented, Stat, type ButtonVariant } from '@shared/ui'
import { fmtNum } from '@shared/format'
import { num, r1, scale, unitOf } from '../../lib/calc'
import { MacroLine } from '../MacroLine'
import type { FoodKind, PickedItem } from '../../lib/types'

/**
 * A candidate waiting for review. `basis` says what the numbers describe:
 * per100 = per 100 g/ml (search, barcode, label photo); total = the whole
 * portion (plate photo, manual entry of a known portion).
 */
export interface Candidate {
  barcode?: string
  name: string
  brand?: string
  image?: string
  type: FoodKind
  basis: 'per100' | 'total'
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  /** Optional hint shown above the values, e.g. "Estimated from your photo". */
  note?: string
}

type Fields = Record<'calories' | 'protein' | 'carbs' | 'fat' | 'fiber', string>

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
  const [name, setName] = useState(candidate.name)
  const [type, setType] = useState<FoodKind>(candidate.type)
  const [f, setF] = useState<Fields>({
    calories: show(candidate.calories),
    protein: show(candidate.protein),
    carbs: show(candidate.carbs),
    fat: show(candidate.fat),
    fiber: show(candidate.fiber),
  })
  const [amount, setAmount] = useState(candidate.basis === 'per100' ? '100' : '1')
  const [busy, setBusy] = useState<number | null>(null)

  const unit = unitOf(type)
  const per100 = candidate.basis === 'per100'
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
      portion_grams: per100 ? qty : 0,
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

  const numberRow = (k: keyof Fields, label: string, unitLabel: string) => (
    <FieldRow label={label} unit={unitLabel}>
      {(id, cls) => <input id={id} inputMode="decimal" value={f[k]} onChange={set(k)} placeholder="0" className={`num ${cls}`} />}
    </FieldRow>
  )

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
        header={per100 ? t('food.review.per100', { unit }) : t('food.review.perPortion')}
        footer={candidate.note}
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
