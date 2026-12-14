import { useTranslation } from 'react-i18next'
import { Segmented } from '@shared/ui'
import { useFilterOptions, type ExerciseFilter } from '../lib/filter'
import type { Exercise, Source } from '../lib/types'
import { useVocab } from '../lib/vocab'
import { Capsule, CapsuleMenu, CapsuleRow, SearchField } from './kit'

/** Search field plus filter capsules, shared by the library and the builder's picker. */
export function FilterBar({
  filter,
  onChange,
  list,
  onCard,
}: {
  filter: ExerciseFilter
  onChange: (f: ExerciseFilter) => void
  list: Exercise[] | undefined
  /** Drawn on a white card (the builder's side panel). */
  onCard?: boolean
}) {
  const { t } = useTranslation()
  const v = useVocab()
  const opts = useFilterOptions(list)
  const set = <K extends keyof ExerciseFilter>(k: K, val: ExerciseFilter[K]) => onChange({ ...filter, [k]: val })
  const parts = [...opts.parts].sort((a, b) => v.bodyPart(a).localeCompare(v.bodyPart(b)))
  const gear = [...opts.gear].sort((a, b) => v.gear(a).localeCompare(v.gear(b)))
  const sources: Source[] = ['hockey', 'library', 'custom']

  return (
    <div className="space-y-3">
      <SearchField value={filter.q} onChange={(q) => set('q', q)} placeholder={t('library.search')} />
      <CapsuleRow label={t('library.filters')}>
        <CapsuleMenu
          onCard={onCard}
          label={t('library.gear')}
          allLabel={t('library.gear')}
          value={filter.gear}
          onChange={(g) => set('gear', g)}
          options={gear.map((q) => ({ value: q.key, label: v.gear(q) }))}
        />
        <CapsuleMenu<Source>
          onCard={onCard}
          label={t('library.source')}
          allLabel={t('library.source')}
          value={filter.source}
          onChange={(s) => set('source', s)}
          options={sources.map((s) => ({ value: s, label: t(`source.${s}`) }))}
        />
        <span className="mx-0.5 w-px shrink-0 self-stretch bg-separator" aria-hidden />
        <Capsule onCard={onCard} selected={!filter.bodyPart} onClick={() => set('bodyPart', '')}>
          {t('library.allParts')}
        </Capsule>
        {parts.map((p) => (
          <Capsule onCard={onCard} key={p} selected={filter.bodyPart === p} onClick={() => set('bodyPart', filter.bodyPart === p ? '' : p)}>
            {v.bodyPart(p)}
          </Capsule>
        ))}
      </CapsuleRow>
    </div>
  )
}

/** "My Gear / Everything" scope switch. */
export function ScopeSwitch({ all, onAll, className }: { all: boolean; onAll: (all: boolean) => void; className?: string }) {
  const { t } = useTranslation()
  return (
    <Segmented
      size="sm"
      className={className}
      label={t('library.scope')}
      value={all ? 'all' : 'mine'}
      onChange={(val) => onAll(val === 'all')}
      options={[
        { value: 'mine', label: t('library.myGear') },
        { value: 'all', label: t('library.everything') },
      ]}
    />
  )
}
