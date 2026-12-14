import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { fmtNum } from '@shared/format'
import { Button, Empty, Field, IconButton, Input, PageHeader, Panel, Spinner } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { FoodPicker } from '../components/picker/FoodPicker'
import { num, sum, unitOf } from '../lib/calc'
import { MacroLine } from '../components/MacroLine'
import { failText, food } from '../lib/data'
import { useFail } from '../lib/hooks'
import type { MealItem, SavedMeal } from '../lib/types'

interface Draft {
  id: number | null
  name: string
  servings: string
  items: MealItem[]
}

const strip = ({ id: _id, meal_id: _mealId, ...rest }: MealItem): MealItem => rest

/** Saved meals: build a meal once, log it from the Today sheet in one tap. */
export default function Meals() {
  const { t } = useTranslation()
  const { toast, confirm } = useUI()
  const fail = useFail()

  const [meals, setMeals] = useState<SavedMeal[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)

  const load = () => {
    setError(null)
    food
      .meals()
      .then(setMeals)
      .catch((err) => setError(failText(err, t('food.meals.loadFailed'), 'load meals')))
  }
  useEffect(load, [])

  const startNew = () => setDraft({ id: null, name: '', servings: '1', items: [] })
  const startEdit = (m: SavedMeal) =>
    setDraft({ id: m.id, name: m.name, servings: String(m.servings > 0 ? m.servings : 1), items: m.items.map(strip) })

  const save = async () => {
    if (!draft) return
    if (!draft.name.trim()) {
      toast(t('food.meals.needName'), 'error')
      return
    }
    if (draft.items.length === 0) {
      toast(t('food.meals.needItems'), 'error')
      return
    }
    setSaving(true)
    try {
      const servings = num(draft.servings)
      const saved = await food.saveMeal(draft.id, {
        name: draft.name.trim(),
        servings: servings > 0 ? servings : 1,
        items: draft.items.map(strip),
      })
      setMeals((prev) => {
        const rest = (prev ?? []).filter((m) => m.id !== saved.id)
        return draft.id ? (prev ?? []).map((m) => (m.id === saved.id ? saved : m)) : [saved, ...rest]
      })
      toast(t('food.meals.saved', { name: saved.name }), 'success')
      setDraft(null)
    } catch (err) {
      fail(err, t('food.meals.saveFailed'), 'save meal')
    } finally {
      setSaving(false)
    }
  }

  const askDelete = (m: SavedMeal) =>
    confirm(
      t('food.meals.deleteBody', { name: m.name }),
      async () => {
        try {
          await food.deleteMeal(m.id)
          setMeals((prev) => (prev ?? []).filter((x) => x.id !== m.id))
          if (draft?.id === m.id) setDraft(null)
          toast(t('food.meals.deleted', { name: m.name }), 'success')
        } catch (err) {
          fail(err, t('food.meals.deleteFailed'), 'delete meal')
        }
      },
      { title: t('food.meals.deleteTitle'), confirmLabel: t('common.delete'), danger: true },
    )

  return (
    <div className="pb-6">
      <PageHeader
        title={t('food.meals.title')}
        kicker={t('food.meals.kicker')}
        actions={
          !draft && (
            <Button variant="goal" icon={<Plus className="h-4 w-4" />} onClick={startNew}>
              {t('food.meals.new')}
            </Button>
          )
        }
      />

      {draft ? (
        <Builder
          draft={draft}
          setDraft={setDraft}
          saving={saving}
          onSave={save}
          onCancel={() => setDraft(null)}
          onAdded={(name) => toast(t('food.toast.addedToMeal', { name }), 'info')}
        />
      ) : error ? (
        <Empty
          title={t('food.err.loadTitle')}
          action={
            <Button variant="line" onClick={load}>
              {t('food.retry')}
            </Button>
          }
        >
          {error}
        </Empty>
      ) : !meals ? (
        <Spinner />
      ) : meals.length === 0 ? (
        <Empty
          title={t('food.meals.emptyTitle')}
          action={
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={startNew}>
              {t('food.meals.build')}
            </Button>
          }
        >
          {t('food.meals.emptyBody')}
        </Empty>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {meals.map((m) => {
            const servings = m.servings > 0 ? m.servings : 1
            const total = sum(m.items)
            return (
              <li key={m.id} className="border border-line bg-board">
                <div className="flex items-start gap-2 border-b border-line px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-display text-xl font-bold uppercase leading-tight">{m.name}</h2>
                    <p className="text-[13px] text-muted">
                      {t('food.meals.summary', { count: m.items.length, servings: fmtNum(servings, 1) })}
                    </p>
                  </div>
                  <IconButton label={t('food.meals.edit', { name: m.name })} onClick={() => startEdit(m)}>
                    <Pencil className="h-4 w-4" />
                  </IconButton>
                  <IconButton label={t('food.meals.delete', { name: m.name })} tone="danger" onClick={() => askDelete(m)} className="-mr-1">
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </div>
                <div className="flex flex-wrap items-end gap-x-5 gap-y-1 px-4 pt-3">
                  <p className="num text-[34px] font-bold leading-none">
                    {fmtNum(total.calories / servings)}
                    <span className="ml-1 text-base font-semibold text-muted">{t('food.meals.kcalPerServing')}</span>
                  </p>
                  <MacroLine
                    as="p"
                    className="pb-0.5 text-sm text-muted"
                    protein={total.protein / servings}
                    carbs={total.carbs / servings}
                    fat={total.fat / servings}
                  />
                </div>
                <ul className="mt-2 divide-y divide-line px-4 pb-2">
                  {m.items.map((i, k) => (
                    <li key={i.id ?? k} className="flex items-baseline gap-2 py-1.5 text-sm">
                      <span className="min-w-0 flex-1 truncate">{i.name}</span>
                      {i.portion_grams > 0 && (
                        <span className="num text-muted">
                          {fmtNum(i.portion_grams)} {unitOf(i.type)}
                        </span>
                      )}
                      <span className="num w-12 text-right font-semibold">{fmtNum(i.calories)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function Builder({
  draft,
  setDraft,
  saving,
  onSave,
  onCancel,
  onAdded,
}: {
  draft: Draft
  setDraft: (d: Draft) => void
  saving: boolean
  onSave: () => void
  onCancel: () => void
  onAdded: (name: string) => void
}) {
  const { t } = useTranslation()
  const total = sum(draft.items)
  const servings = num(draft.servings) > 0 ? num(draft.servings) : 1

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <Panel title={draft.id ? t('food.meals.editTitle') : t('food.meals.newTitle')}>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault()
            onSave()
          }}
        >
          <div className="grid grid-cols-[1fr_96px] gap-3">
            <Field label={t('food.meals.name')}>
              {(id) => (
                <Input
                  id={id}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={t('food.meals.namePlaceholder')}
                  maxLength={100}
                />
              )}
            </Field>
            <Field label={t('food.meals.servings')}>
              {(id) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  value={draft.servings}
                  onChange={(e) => setDraft({ ...draft, servings: e.target.value })}
                  className="num"
                />
              )}
            </Field>
          </div>

          <div>
            <h3 className="rule-heading">{t('food.meals.items')}</h3>
            {draft.items.length === 0 ? (
              <p className="py-3 text-sm text-muted">{t('food.meals.itemsEmpty')}</p>
            ) : (
              <ul className="divide-y divide-line">
                {draft.items.map((i, k) => (
                  <li key={k} className="flex items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium">{i.name}</p>
                      <MacroLine
                        as="p"
                        className="text-[13px] text-muted"
                        amount={i.portion_grams > 0 ? `${fmtNum(i.portion_grams)} ${unitOf(i.type)}` : undefined}
                        protein={i.protein}
                        carbs={i.carbs}
                        fat={i.fat}
                      />
                    </div>
                    <span className="num text-lg font-semibold">{fmtNum(i.calories)}</span>
                    <IconButton
                      label={t('food.plate.remove', { name: i.name })}
                      onClick={() => setDraft({ ...draft, items: draft.items.filter((_, j) => j !== k) })}
                      className="-mr-1"
                    >
                      <X className="h-4 w-4" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {draft.items.length > 0 && (
            <dl className="grid grid-cols-2 gap-3 border-t-2 border-ink pt-3">
              <div>
                <dt className="text-[13px] font-medium text-muted">{t('food.meals.total')}</dt>
                <dd className="num text-[28px] font-bold leading-none">
                  {fmtNum(total.calories)} <span className="text-sm text-muted">{t('unit.kcal')}</span>
                </dd>
              </div>
              <div>
                <dt className="text-[13px] font-medium text-muted">{t('food.meals.perServing')}</dt>
                <dd className="num text-[28px] font-bold leading-none">
                  {fmtNum(total.calories / servings)} <span className="text-sm text-muted">{t('unit.kcal')}</span>
                </dd>
                <MacroLine
                  as="dd"
                  className="mt-1 text-[13px] text-muted"
                  protein={total.protein / servings}
                  carbs={total.carbs / servings}
                  fat={total.fat / servings}
                  fiber={total.fiber / servings}
                />
              </div>
            </dl>
          )}

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="ghost" onClick={onCancel} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="goal" loading={saving}>
              {t('food.meals.save')}
            </Button>
          </div>
        </form>
      </Panel>

      <Panel title={t('food.meals.addItems')}>
        <FoodPicker
          actions={[
            {
              label: t('food.meals.addToMeal'),
              variant: 'primary',
              onPick: (item) => {
                setDraft({ ...draft, items: [...draft.items, { ...item }] })
                onAdded(item.name)
              },
            },
          ]}
        />
      </Panel>
    </div>
  )
}
