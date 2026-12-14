import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, SearchX } from 'lucide-react'
import { Button, Empty, Group, Spinner } from '@shared/ui'
import { unitOf } from '../../lib/calc'
import { MacroLine } from '../MacroLine'
import { food } from '../../lib/data'
import { useFail } from '../../lib/hooks'
import { SUGGESTIONS } from '../../lib/suggestions'
import type { Entry, MealName, Product } from '../../lib/types'
import { fromProduct, type Candidate } from './candidate'
import { ItemRow } from './ItemRow'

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

  const pickEntry = (e: Entry) =>
    onPick({
      barcode: e.barcode,
      name: e.name,
      type: e.type,
      basis: 'total',
      source: 'history',
      servingGrams: e.portion_grams > 0 ? e.portion_grams : undefined,
      calories: e.calories,
      protein: e.protein,
      carbs: e.carbs,
      fat: e.fat,
      fiber: e.fiber,
    })

  return (
    <div>
      <form
        role="search"
        className="mb-6 flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault()
          run()
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-label2" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('food.search.placeholder')}
            aria-label={t('food.search.label')}
            enterKeyHint="search"
            className="h-10 w-full rounded-md bg-fill pl-9 pr-3 text-body text-label placeholder:text-label2 focus:outline-none focus:ring-4 focus:ring-tint/20 dark:bg-[#767680]/25"
          />
        </div>
        <Button type="submit" variant="plain" disabled={!q.trim()} loading={busy} className="-mr-2">
          {t('common.search')}
        </Button>
      </form>

      {busy ? (
        <Spinner label={t('food.search.busy')} />
      ) : results ? (
        results.length === 0 ? (
          <Empty icon={<SearchX />} title={t('food.search.noneTitle')}>
            {t('food.search.none')}
          </Empty>
        ) : (
          <Group
            header={t('food.search.results', { count: results.length })}
            footer={results.some((p) => p.source === 'nevo') ? t('food.search.nevoCredit') : undefined}
            className="mb-0"
          >
            {results.map((p, i) => {
              const c = fromProduct(p)
              const source = c.source ? t(`food.source.${c.source}`) : undefined
              return (
                <ItemRow
                  key={`${c.source ?? ''}-${c.barcode ?? ''}-${p.name}-${i}`}
                  name={c.name || t('food.unnamed')}
                  detail={
                    c.brand && source ? (
                      <>
                        <span className="block truncate">{c.brand}</span>
                        <span className="block text-footnote text-label3">{source}</span>
                      </>
                    ) : (
                      c.brand || source
                    )
                  }
                  image={c.image}
                  kcal={c.calories}
                  kcalNote={
                    c.basis === 'per100'
                      ? t('food.per100short', { unit: unitOf(c.type) })
                      : c.servingGrams
                        ? t('food.perAmountShort', { n: Math.round(c.servingGrams), unit: unitOf(c.type) })
                        : t('food.perPortionShort')
                  }
                  onClick={() => onPick(c)}
                />
              )
            })}
          </Group>
        )
      ) : meal ? (
        <>
          {usual.length > 0 && (
            <Group header={t('food.search.usual')}>
              {usual.map((e) => (
                <ItemRow
                  key={e.id}
                  name={e.name}
                  detail={
                    e.portion_grams > 0 ? `${Math.round(e.portion_grams)} ${unitOf(e.type)}` : t('food.search.lastTime')
                  }
                  kcal={e.calories}
                  kcalNote={t('unit.kcal')}
                  onClick={() => pickEntry(e)}
                />
              ))}
            </Group>
          )}
          <Group header={t('food.search.suggested', { meal: t(`food.meal.${meal}`) })} className="mb-0">
            {SUGGESTIONS[meal].map((s) => (
              <ItemRow
                key={s.name.en}
                name={s.name[lang]}
                detail={<MacroLine protein={s.protein} carbs={s.carbs} fat={s.fat} />}
                kcal={s.calories}
                kcalNote={t('food.per100short', { unit: unitOf(s.type) })}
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
          </Group>
        </>
      ) : (
        <p className="px-4 text-footnote text-label2">{t('food.search.hint')}</p>
      )}
    </div>
  )
}
