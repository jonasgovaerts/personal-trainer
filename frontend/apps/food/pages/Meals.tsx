import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookMarked, CloudOff, MinusCircle, Plus } from 'lucide-react'
import { fmtNum } from '@shared/format'
import { Button, Empty, FieldRow, Group, IconButton, PageHeader, Row, Sheet, Spinner } from '@shared/ui'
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
  const [editing, setEditing] = useState(false)

  const load = () => {
    setError(null)
    food
      .meals()
      .then(setMeals)
      .catch((err) => setError(failText(err, t('food.meals.loadFailed'), 'load meals')))
  }
  useEffect(load, [])

  // Leave edit mode once there is nothing left to edit.
  useEffect(() => {
    if (meals && meals.length === 0) setEditing(false)
  }, [meals])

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

  const askDelete = (m: { id: number; name: string }) =>
    confirm(
      t('food.meals.deleteBody', { name: m.name }),
      async () => {
        try {
          await food.deleteMeal(m.id)
          setMeals((prev) => (prev ?? []).filter((x) => x.id !== m.id))
          setDraft((d) => (d?.id === m.id ? null : d))
          toast(t('food.meals.deleted', { name: m.name }), 'success')
        } catch (err) {
          fail(err, t('food.meals.deleteFailed'), 'delete meal')
        }
      },
      { title: t('food.meals.deleteTitle'), confirmLabel: t('common.delete'), danger: true },
    )

  const hasMeals = !!meals && meals.length > 0

  return (
    <div className="pb-6">
      <PageHeader
        title={t('food.meals.title')}
        actions={
          <>
            {hasMeals && (
              <Button size="sm" variant="plain" onClick={() => setEditing((e) => !e)} className={editing ? 'font-bold' : undefined}>
                {editing ? t('common.done') : t('common.edit')}
              </Button>
            )}
            <IconButton label={t('food.meals.new')} onClick={startNew}>
              <Plus />
            </IconButton>
          </>
        }
      />

      {error ? (
        <Empty
          icon={<CloudOff />}
          title={t('food.err.loadTitle')}
          action={
            <Button variant="tinted" onClick={load}>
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
          icon={<BookMarked />}
          title={t('food.meals.emptyTitle')}
          action={
            <Button icon={<Plus strokeWidth={2.5} />} onClick={startNew}>
              {t('food.meals.build')}
            </Button>
          }
        >
          {t('food.meals.emptyBody')}
        </Empty>
      ) : (
        <Group footer={t('food.meals.footer')} className="max-w-3xl">
          {meals.map((m) => {
            const servings = m.servings > 0 ? m.servings : 1
            const total = sum(m.items)
            return (
              <Row
                key={m.id}
                icon={
                  editing ? (
                    <IconButton
                      label={t('food.meals.delete', { name: m.name })}
                      tone="red"
                      className="-my-2 -ml-2.5 -mr-1"
                      onClick={() => askDelete(m)}
                    >
                      <MinusCircle className="fill-red text-white" />
                    </IconButton>
                  ) : undefined
                }
                title={m.name}
                subtitle={
                  <>
                    <span className="block truncate">{m.items.map((i) => i.name).join(', ')}</span>
                    <MacroLine
                      as="span"
                      className="mt-0.5"
                      amount={t('food.meals.servingsShort', { count: servings, n: fmtNum(servings, 1) })}
                      protein={total.protein / servings}
                      carbs={total.carbs / servings}
                      fat={total.fat / servings}
                    />
                  </>
                }
                value={
                  <span className="block leading-tight">
                    <span className="block text-body text-label">{fmtNum(total.calories / servings)}</span>
                    <span className="block text-caption2 text-label2">{t('food.meals.kcalPerServing')}</span>
                  </span>
                }
                chevron={!editing}
                onClick={editing ? undefined : () => startEdit(m)}
              />
            )
          })}
        </Group>
      )}

      <Builder
        draft={draft}
        setDraft={setDraft}
        saving={saving}
        onSave={save}
        onClose={() => setDraft(null)}
        onDelete={draft?.id ? () => askDelete({ id: draft.id as number, name: draft.name || t('food.meals.untitled') }) : undefined}
        onAdded={(name) => toast(t('food.toast.addedToMeal', { name }), 'info')}
      />
    </div>
  )
}

function Builder({
  draft,
  setDraft,
  saving,
  onSave,
  onClose,
  onDelete,
  onAdded,
}: {
  draft: Draft | null
  setDraft: (d: Draft) => void
  saving: boolean
  onSave: () => void
  onClose: () => void
  onDelete?: () => void
  onAdded: (name: string) => void
}) {
  const { t } = useTranslation()
  const formId = useId()

  return (
    <Sheet
      open={!!draft}
      onClose={onClose}
      wide
      title={draft?.id ? t('food.meals.editTitle') : t('food.meals.newTitle')}
      trailing={
        <Button type="submit" form={formId} variant="plain" loading={saving}>
          {t('common.save')}
        </Button>
      }
    >
      {draft && <BuilderBody formId={formId} draft={draft} setDraft={setDraft} onSave={onSave} onDelete={onDelete} onAdded={onAdded} />}
    </Sheet>
  )
}

function BuilderBody({
  formId,
  draft,
  setDraft,
  onSave,
  onDelete,
  onAdded,
}: {
  formId: string
  draft: Draft
  setDraft: (d: Draft) => void
  onSave: () => void
  onDelete?: () => void
  onAdded: (name: string) => void
}) {
  const { t } = useTranslation()
  const total = sum(draft.items)
  const servings = num(draft.servings) > 0 ? num(draft.servings) : 1

  return (
    <>
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault()
          onSave()
        }}
      >
        <Group>
          <FieldRow label={t('food.meals.name')}>
            {(id, cls) => (
              <input
                id={id}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder={t('food.meals.namePlaceholder')}
                maxLength={100}
                className={cls}
              />
            )}
          </FieldRow>
          <FieldRow label={t('food.meals.servings')}>
            {(id, cls) => (
              <input
                id={id}
                inputMode="decimal"
                value={draft.servings}
                onChange={(e) => setDraft({ ...draft, servings: e.target.value })}
                className={`num ${cls}`}
              />
            )}
          </FieldRow>
        </Group>
      </form>

      <Group
        header={t('food.meals.items')}
        footer={
          draft.items.length > 0 ? (
            <span className="num">
              {t('food.meals.totals', { total: fmtNum(total.calories), per: fmtNum(total.calories / servings) })}
            </span>
          ) : (
            t('food.meals.itemsEmpty')
          )
        }
      >
        {draft.items.length === 0 ? (
          <Row title={<span className="text-label2">{t('food.meals.noItems')}</span>} />
        ) : (
          draft.items.map((i, k) => (
            <Row
              key={k}
              title={i.name}
              subtitle={
                <MacroLine
                  amount={i.portion_grams > 0 ? `${fmtNum(i.portion_grams)} ${unitOf(i.type)}` : undefined}
                  protein={i.protein}
                  carbs={i.carbs}
                  fat={i.fat}
                />
              }
              value={fmtNum(i.calories)}
              accessory={
                <IconButton
                  label={t('food.plate.remove', { name: i.name })}
                  tone="red"
                  className="-mr-3"
                  onClick={() => setDraft({ ...draft, items: draft.items.filter((_, j) => j !== k) })}
                >
                  <MinusCircle />
                </IconButton>
              }
            />
          ))
        )}
      </Group>

      <h3 className="mb-2 px-4 text-footnote text-label2">{t('food.meals.addItems')}</h3>
      <FoodPicker
        actions={[
          {
            label: t('food.meals.addToMeal'),
            variant: 'filled',
            onPick: (item) => {
              setDraft({ ...draft, items: [...draft.items, { ...item }] })
              onAdded(item.name)
            },
          },
        ]}
      />

      {onDelete && (
        <Group className="mb-0 mt-8">
          <Row title={t('food.meals.deleteMeal')} destructive center onClick={onDelete} />
        </Group>
      )}
    </>
  )
}
