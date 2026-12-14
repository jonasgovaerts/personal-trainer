import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search } from 'lucide-react'
import { Button, Input, Rule, Spinner } from '@shared/ui'
import { unitOf, asKind } from '../../lib/calc'
import { MacroLine } from '../MacroLine'
import { food } from '../../lib/data'
import { useFail } from '../../lib/hooks'
import { SUGGESTIONS } from '../../lib/suggestions'
import type { Entry, MealName, Product } from '../../lib/types'
import type { Candidate } from './Review'
import { ItemRow } from './ItemRow'

export function fromProduct(p: Product, barcode?: string): Candidate {
  return {
    barcode,
    name: p.name?.trim() || '',
    brand: p.brand?.trim() || undefined,
    image: p.image || undefined,
    type: asKind(p.type),
    basis: 'per100',
    calories: Number(p.calories) || 0,
    protein: Number(p.protein) || 0,
    carbs: Number(p.carbs) || 0,
    fat: Number(p.fat) || 0,
    fiber: Number(p.fiber) || 0,
  }
}

/** The three things most often logged for this meal, as they were last logged. */
function frequent(history: Entry[], meal: MealName): Entry[] {
  const counts = new Map<string, { n: number; entry: Entry }>()
  for (const e of history) {
    if (e.meal !== meal) continue
    const key = e.name.toLowerCase().trim()
    if (!key || key === 'water') continue
    const c = counts.get(key)
    if (c) c.n += 1
    else counts.set(key, { n: 1, entry: e })
  }
  return [...counts.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
    .map((c) => c.entry)
}

export function SearchTab({
  onPick,
  meal,
  history,
}: {
  onPick: (c: Candidate) => void
  /** When set, show frequent and suggested items for this meal before a search. */
  meal?: MealName
  history?: Entry[]
}) {
  const { t, i18n } = useTranslation()
  const fail = useFail()
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Product[] | null>(null)
  const [busy, setBusy] = useState(false)

  const usual = useMemo(() => (meal && history ? frequent(history, meal) : []), [history, meal])
  const lang = i18n.language === 'nl' ? 'nl' : 'en'

  const run = async () => {
    const query = q.trim()
    if (!query || busy) return
    setBusy(true)
    setResults(null)
    try {
      setResults(await food.search(query))
    } catch (err) {
      fail(err, t('food.err.search'), 'search')
      setResults([])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          run()
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('food.search.placeholder')}
            aria-label={t('food.search.label')}
            className="pl-9"
            enterKeyHint="search"
          />
        </div>
        <Button type="submit" variant="primary" disabled={!q.trim()} loading={busy} className="h-11">
          {t('common.search')}
        </Button>
      </form>

      {busy ? (
        <Spinner label={t('food.search.busy')} />
      ) : results ? (
        results.length === 0 ? (
          <p className="py-6 text-sm text-muted">{t('food.search.none')}</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {results.map((p, i) => {
              const c = fromProduct(p)
              return (
                <ItemRow
                  key={`${p.name}-${i}`}
                  name={c.name || t('food.unnamed')}
                  detail={c.brand}
                  image={c.image}
                  kcal={c.calories}
                  kcalNote={t('food.per100short', { unit: unitOf(c.type) })}
                  label={t('food.pick', { name: c.name })}
                  onClick={() => onPick(c)}
                />
              )
            })}
          </ul>
        )
      ) : meal ? (
        <div>
          {usual.length > 0 && (
            <>
              <Rule className="mb-1 mt-0">{t('food.search.usual')}</Rule>
              <ul className="mb-4 divide-y divide-line">
                {usual.map((e) => (
                  <ItemRow
                    key={e.id}
                    name={e.name}
                    detail={
                      e.portion_grams > 0
                        ? `${Math.round(e.portion_grams)} ${unitOf(e.type)}`
                        : t('food.search.lastTime')
                    }
                    kcal={e.calories}
                    kcalNote={t('unit.kcal')}
                    label={t('food.pick', { name: e.name })}
                    onClick={() =>
                      onPick({
                        barcode: e.barcode,
                        name: e.name,
                        type: e.type,
                        basis: 'total',
                        calories: e.calories,
                        protein: e.protein,
                        carbs: e.carbs,
                        fat: e.fat,
                        fiber: e.fiber,
                      })
                    }
                  />
                ))}
              </ul>
            </>
          )}
          <Rule className="mb-1 mt-0">{t('food.search.suggested', { meal: t(`food.meal.${meal}`) })}</Rule>
          <ul className="divide-y divide-line">
            {SUGGESTIONS[meal].map((s) => (
              <ItemRow
                key={s.name.en}
                name={s.name[lang]}
                detail={<MacroLine protein={s.protein} carbs={s.carbs} fat={s.fat} />}
                kcal={s.calories}
                kcalNote={t('food.per100short', { unit: unitOf(s.type) })}
                label={t('food.pick', { name: s.name[lang] })}
                onClick={() =>
                  onPick({
                    name: s.name[lang],
                    type: s.type,
                    basis: 'per100',
                    calories: s.calories,
                    protein: s.protein,
                    carbs: s.carbs,
                    fat: s.fat,
                    fiber: s.fiber,
                  })
                }
              />
            ))}
          </ul>
        </div>
      ) : (
        <p className="py-6 text-sm text-muted">{t('food.search.hint')}</p>
      )}
    </div>
  )
}
