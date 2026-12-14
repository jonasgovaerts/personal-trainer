import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Plus, Search, X } from 'lucide-react'
import { Button, Empty, Input, PageHeader, Segmented, Select, Spinner } from '@shared/ui'
import { ExerciseForm } from '../components/ExerciseForm'
import { ExerciseSheet } from '../components/ExerciseSheet'
import { ExerciseTile } from '../components/ExerciseTile'
import { GearHint } from '../components/GearHint'
import { useExercises } from '../lib/data'
import { emptyFilter, useFilteredExercises, useFilterOptions, type ExerciseFilter } from '../lib/filter'
import type { Exercise } from '../lib/types'
import { useVocab } from '../lib/vocab'

const PAGE = 40

/** Search, body part, gear and source filters shared by the library and the builder picker. */
export function FilterBar({
  filter,
  onChange,
  list,
  all,
  onAll,
  compact,
}: {
  filter: ExerciseFilter
  onChange: (f: ExerciseFilter) => void
  list: Exercise[] | undefined
  all: boolean
  onAll: (all: boolean) => void
  compact?: boolean
}) {
  const { t } = useTranslation()
  const v = useVocab()
  const opts = useFilterOptions(list)
  const set = <K extends keyof ExerciseFilter>(k: K, val: ExerciseFilter[K]) => onChange({ ...filter, [k]: val })
  const parts = [...opts.parts].sort((a, b) => v.bodyPart(a).localeCompare(v.bodyPart(b)))
  const gear = [...opts.gear].sort((a, b) => v.gear(a).localeCompare(v.gear(b)))

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input
          type="search"
          value={filter.q}
          onChange={(e) => set('q', e.target.value)}
          placeholder={t('library.search')}
          aria-label={t('library.search')}
          className="pl-9"
        />
      </div>
      <div className={compact ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_auto]'}>
        <Select value={filter.bodyPart} onChange={(e) => set('bodyPart', e.target.value)} aria-label={t('library.bodyPart')}>
          <option value="">{t('library.anyBodyPart')}</option>
          {parts.map((p) => (
            <option key={p} value={p}>
              {v.bodyPart(p)}
            </option>
          ))}
        </Select>
        <Select value={filter.gear} onChange={(e) => set('gear', e.target.value)} aria-label={t('library.gear')}>
          <option value="">{t('library.anyGear')}</option>
          {gear.map((q) => (
            <option key={q.key} value={q.key}>
              {v.gear(q)}
            </option>
          ))}
        </Select>
        {!compact && (
          <Segmented
            className="col-span-2 self-center justify-self-start sm:col-span-1"
            value={all ? 'all' : 'mine'}
            onChange={(val) => onAll(val === 'all')}
            options={[
              { value: 'mine', label: t('library.myGear') },
              { value: 'all', label: t('library.everything') },
            ]}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          size="sm"
          value={filter.source || 'any'}
          onChange={(val) => set('source', val === 'any' ? '' : (val as ExerciseFilter['source']))}
          options={[
            { value: 'any', label: t('library.sourceAll') },
            { value: 'hockey', label: t('source.hockey') },
            { value: 'library', label: t('source.library') },
            { value: 'custom', label: t('source.custom') },
          ]}
        />
        {compact && (
          <Segmented
            size="sm"
            value={all ? 'all' : 'mine'}
            onChange={(val) => onAll(val === 'all')}
            options={[
              { value: 'mine', label: t('library.myGear') },
              { value: 'all', label: t('library.everything') },
            ]}
          />
        )}
      </div>
    </div>
  )
}

export default function Library() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams<{ id?: string }>()
  const openId = id && /^\d+$/.test(id) ? Number(id) : null

  const [all, setAll] = useState(false)
  const [filter, setFilter] = useState<ExerciseFilter>(emptyFilter)
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState<Exercise | null | undefined>(undefined)
  const { data, loading, error, reload } = useExercises(all)
  const list = useFilteredExercises(data, filter)
  const filtered = filter.q !== '' || filter.bodyPart !== '' || filter.gear !== '' || filter.source !== ''

  useEffect(() => setLimit(PAGE), [filter, all])

  const close = () => navigate('/library')

  return (
    <>
      <PageHeader
        title={t('library.title')}
        kicker={data ? t('library.count', { count: data.length }) : undefined}
        actions={
          <Button variant="line" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing(null)}>
            {t('library.new')}
          </Button>
        }
      />
      <GearHint />

      <FilterBar filter={filter} onChange={setFilter} list={data} all={all} onAll={setAll} />

      <div className="mb-3 mt-5 flex items-center justify-between gap-3 border-b border-line pb-2">
        <p className="num text-[15px] font-semibold uppercase tracking-board text-muted" aria-live="polite">
          {t('library.showing', { count: list.length })}
        </p>
        {filtered && (
          <button
            type="button"
            onClick={() => setFilter(emptyFilter)}
            className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('library.clear')}
          </button>
        )}
      </div>

      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <Empty title={t('library.loadErrorTitle')} action={<Button variant="line" onClick={reload}>{t('library.retry')}</Button>}>
          {t('library.loadErrorBody')}
        </Empty>
      ) : list.length === 0 ? (
        <Empty
          title={t('library.emptyTitle')}
          action={
            !all ? (
              <Button variant="line" onClick={() => setAll(true)}>
                {t('library.searchEverything')}
              </Button>
            ) : (
              <Button variant="line" onClick={() => setFilter(emptyFilter)}>
                {t('library.clear')}
              </Button>
            )
          }
        >
          {all ? t('library.emptyBodyAll') : t('library.emptyBodyMine')}
        </Empty>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {list.slice(0, limit).map((e) => (
              <ExerciseTile key={e.id} exercise={e} onOpen={() => navigate(`/library/${e.id}`)} />
            ))}
          </div>
          {list.length > limit && (
            <div className="mt-5 flex flex-col items-center gap-2">
              <p className="num text-sm text-muted">{t('library.shown', { shown: limit, total: list.length })}</p>
              <Button variant="line" onClick={() => setLimit((n) => n + PAGE * 2)}>
                {t('library.showMore')}
              </Button>
            </div>
          )}
        </>
      )}

      <ExerciseSheet
        id={openId}
        onClose={close}
        onEdit={(e) => {
          setEditing(e)
          close()
        }}
        onDeleted={() => {
          reload()
          close()
        }}
      />
      <ExerciseForm
        open={editing !== undefined}
        exercise={editing}
        onClose={() => setEditing(undefined)}
        onSaved={(e) => {
          setEditing(undefined)
          reload()
          navigate(`/library/${e.id}`)
        }}
      />
    </>
  )
}
