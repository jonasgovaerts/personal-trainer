import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Segmented } from '@shared/ui'
import { Review, type Candidate, type ReviewAction } from './Review'

/** Type in your own numbers, either for the whole portion or per 100 g/ml. */
export function ManualTab({ actions }: { actions: ReviewAction[] }) {
  const { t } = useTranslation()
  const [basis, setBasis] = useState<Candidate['basis']>('total')
  // Bumped after a successful add so the form clears.
  const [round, setRound] = useState(0)

  const wrapped = actions.map((a) => ({
    ...a,
    onPick: async (item: Parameters<ReviewAction['onPick']>[0]) => {
      await a.onPick(item)
      setRound((r) => r + 1)
    },
  }))

  return (
    <div>
      <Segmented
        className="mb-5 flex w-full"
        label={t('food.manual.basis')}
        value={basis}
        onChange={setBasis}
        options={[
          { value: 'total', label: t('food.manual.whole') },
          { value: 'per100', label: t('food.manual.per100') },
        ]}
      />
      <Review
        key={`${basis}-${round}`}
        candidate={{ name: '', type: 'food', basis, calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }}
        actions={wrapped}
      />
    </div>
  )
}
