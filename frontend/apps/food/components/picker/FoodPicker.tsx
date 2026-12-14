import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@shared/cn'
import type { Entry, MealName, PickedItem, SavedMeal } from '../../lib/types'
import { BarcodeTab } from './BarcodeTab'
import { ManualTab } from './ManualTab'
import { PhotoTab } from './PhotoTab'
import { Review, type Candidate, type ReviewAction } from './Review'
import { SavedMealsTab } from './SavedMealsTab'
import { SearchTab } from './SearchTab'

type Tab = 'search' | 'saved' | 'barcode' | 'photo' | 'manual'

export interface PickerAction {
  label: string
  variant: ReviewAction['variant']
  /** Throw (after telling the user) to keep the review open. */
  onPick: (item: PickedItem) => Promise<void> | void
}

/**
 * Every way to find something to log: search, saved meals, barcode, photo,
 * manual. Whatever is found goes through the review step, which hands the
 * scaled item to one of `actions` (the last one is the main action).
 */
export function FoodPicker({
  actions,
  meal,
  history,
  saved,
}: {
  actions: PickerAction[]
  meal?: MealName
  history?: Entry[]
  saved?: { meals: SavedMeal[] | null; onLog: (m: SavedMeal, servings: number) => Promise<void>; onClose: () => void }
}) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('search')
  const [candidate, setCandidate] = useState<Candidate | null>(null)

  const tabs: { id: Tab; label: string }[] = [
    { id: 'search', label: t('food.tab.search') },
    ...(saved ? [{ id: 'saved' as const, label: t('food.tab.saved') }] : []),
    { id: 'barcode', label: t('food.tab.barcode') },
    { id: 'photo', label: t('food.tab.photo') },
    { id: 'manual', label: t('food.tab.manual') },
  ]

  if (candidate) {
    return (
      <Review
        candidate={candidate}
        onBack={() => setCandidate(null)}
        actions={actions.map((a) => ({
          ...a,
          onPick: async (item) => {
            await a.onPick(item)
            setCandidate(null)
          },
        }))}
      />
    )
  }

  return (
    <div>
      <div role="tablist" aria-label={t('food.tab.how')} className="scroll-thin -mx-1 mb-4 flex overflow-x-auto border-b border-line">
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setTab(x.id)}
            className={cn(
              'relative shrink-0 px-3 pb-2.5 pt-1 font-display text-[15px] font-semibold uppercase tracking-board transition-colors',
              tab === x.id ? 'text-ink' : 'text-muted hover:text-ink',
            )}
          >
            {x.label}
            {tab === x.id && <span className="absolute inset-x-3 -bottom-px h-[3px] bg-ink" />}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'search' && <SearchTab onPick={setCandidate} meal={meal} history={history} />}
        {tab === 'saved' && saved && <SavedMealsTab {...saved} />}
        {tab === 'barcode' && <BarcodeTab onPick={setCandidate} onTryPhoto={() => setTab('photo')} />}
        {tab === 'photo' && <PhotoTab onPick={setCandidate} />}
        {tab === 'manual' && <ManualTab actions={actions} />}
      </div>
    </div>
  )
}
