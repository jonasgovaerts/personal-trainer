import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@shared/cn'
import { BookMarked, Camera, PenLine, ScanBarcode, Search } from 'lucide-react'
import type { Entry, MealName, PickedItem, SavedMeal } from '../../lib/types'
import { BarcodeTab } from './BarcodeTab'
import { ManualTab } from './ManualTab'
import { PhotoTab, type PhotoMode } from './PhotoTab'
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
  onReviewing,
}: {
  actions: PickerAction[]
  meal?: MealName
  history?: Entry[]
  saved?: { meals: SavedMeal[] | null; onLog: (m: SavedMeal, servings: number) => Promise<void>; onClose: () => void }
  /** Told when the review step opens or closes, so the host can hide competing actions. */
  onReviewing?: (reviewing: boolean) => void
}) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('search')
  const [photoMode, setPhotoMode] = useState<PhotoMode>('plate')
  const [candidate, setCandidate] = useState<Candidate | null>(null)

  useEffect(() => onReviewing?.(!!candidate), [candidate])
  useEffect(() => () => onReviewing?.(false), [])

  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'search', label: t('food.tab.search'), icon: <Search /> },
    ...(saved ? [{ id: 'saved' as const, label: t('food.tab.saved'), icon: <BookMarked /> }] : []),
    { id: 'barcode', label: t('food.tab.barcode'), icon: <ScanBarcode /> },
    { id: 'photo', label: t('food.tab.photo'), icon: <Camera /> },
    { id: 'manual', label: t('food.tab.manual'), icon: <PenLine /> },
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
      <div
        role="tablist"
        aria-label={t('food.tab.how')}
        className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4"
      >
        {tabs.map((x) => {
          const on = tab === x.id
          return (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => {
                setTab(x.id)
                if (x.id === 'photo' && tab !== 'photo') setPhotoMode('plate')
              }}
              className="group flex h-11 shrink-0 items-center"
            >
              <span
                className={cn(
                  'inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-subhead font-semibold transition-colors [&_svg]:h-4 [&_svg]:w-4',
                  on ? 'bg-tint text-white' : 'bg-card text-label group-hover:bg-fill',
                )}
              >
                {x.icon}
                {x.label}
              </span>
            </button>
          )
        })}
      </div>

      <div role="tabpanel">
        {tab === 'search' && <SearchTab onPick={setCandidate} meal={meal} history={history} />}
        {tab === 'saved' && saved && <SavedMealsTab {...saved} />}
        {tab === 'barcode' && (
          <BarcodeTab
            onPick={setCandidate}
            onPhotoLabel={() => {
              setPhotoMode('label')
              setTab('photo')
            }}
          />
        )}
        {tab === 'photo' && <PhotoTab key={photoMode} onPick={setCandidate} initialMode={photoMode} />}
        {tab === 'manual' && <ManualTab actions={actions} />}
      </div>
    </div>
  )
}
