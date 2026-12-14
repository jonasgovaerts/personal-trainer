import { useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft } from 'lucide-react'
import { Button, Field, Input, Segmented } from '@shared/ui'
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
  variant: 'goal' | 'primary' | 'line'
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

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault()
        pick(actions.length - 1)
      }}
    >
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="-mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          {t('food.review.back')}
        </button>
      )}

      <div className="flex items-start gap-4">
        {candidate.image && (
          <img src={candidate.image} alt="" className="h-16 w-16 shrink-0 border border-line object-cover" />
        )}
        <Field label={t('food.field.name')} className="min-w-0 flex-1" hint={candidate.brand || undefined}>
          {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required />}
        </Field>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          size="sm"
          value={type}
          onChange={setType}
          options={[
            { value: 'food', label: t('food.kind.food') },
            { value: 'drink', label: t('food.kind.drink') },
          ]}
        />
        <p className="text-sm text-muted">
          {per100 ? t('food.review.per100', { unit }) : t('food.review.perPortion')}
        </p>
      </div>

      {candidate.note && <p className="border-l-2 border-warn pl-3 text-sm text-muted">{candidate.note}</p>}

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

      <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line pt-4">
        <Field
          label={per100 ? t(type === 'drink' ? 'food.review.howMuchDrink' : 'food.review.howMuchEat') : t('food.review.servings')}
          unit={per100 ? unit : '×'}
          className="w-40"
        >
          {(id) => (
            <Input
              id={id}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="num h-12 text-2xl font-bold"
            />
          )}
        </Field>
        <div className="text-right">
          <div className="text-[13px] font-medium text-muted">{t('food.review.youLog')}</div>
          <div className="num text-[34px] font-bold leading-none">
            {fmtNum(result.calories)}
            <span className="ml-1 text-sm font-semibold text-muted">{t('unit.kcal')}</span>
          </div>
          <MacroLine as="div" className="mt-1 text-sm text-muted" protein={result.protein} carbs={result.carbs} fat={result.fat} />
        </div>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
        {actions.map((a, i) => (
          <Button
            key={a.label}
            type={i === actions.length - 1 ? 'submit' : 'button'}
            variant={a.variant}
            size="lg"
            disabled={!valid || (busy !== null && busy !== i)}
            loading={busy === i}
            onClick={i === actions.length - 1 ? undefined : () => pick(i)}
          >
            {a.label}
          </Button>
        ))}
      </div>
    </form>
  )
}
