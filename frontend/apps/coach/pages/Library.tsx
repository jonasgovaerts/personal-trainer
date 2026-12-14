import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Plus, SearchX } from 'lucide-react'
import { fmtNum } from '@shared/format'
import { Button, Empty, IconButton, PageHeader, Spinner } from '@shared/ui'
import { ExerciseForm } from '../components/ExerciseForm'
import { ExerciseSheet } from '../components/ExerciseSheet'
import { ExerciseTile } from '../components/ExerciseTile'
import { FilterBar, ScopeSwitch } from '../components/Filters'
import { GearHint } from '../components/GearHint'
import { useExercises } from '../lib/data'
import { emptyFilter, useFilteredExercises, type ExerciseFilter } from '../lib/filter'
import type { Exercise } from '../lib/types'

const PAGE = 48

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
        actions={
          <IconButton label={t('library.new')} onClick={() => setEditing(null)}>
            <Plus />
          </IconButton>
        }
      />
      <GearHint />

      <FilterBar filter={filter} onChange={setFilter} list={data} />

      <div className="mb-3 mt-4 flex min-h-8 items-center justify-between gap-3">
        <p className="text-footnote text-label2" aria-live="polite">
          {data ? t('library.showing', { count: list.length, n: fmtNum(list.length) }) : ''}
          {filtered && (
            <button type="button" onClick={() => setFilter(emptyFilter)} className="ml-2 text-tint hover:underline">
              {t('library.clear')}
            </button>
          )}
        </p>
        <ScopeSwitch all={all} onAll={setAll} />
      </div>

      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <Empty
          title={t('library.loadErrorTitle')}
          action={
            <Button variant="tinted" onClick={reload}>
              {t('library.retry')}
            </Button>
          }
        >
          {t('library.loadErrorBody')}
        </Empty>
      ) : list.length === 0 ? (
        <Empty
          icon={<SearchX />}
          title={t('library.emptyTitle')}
          action={
            !all ? (
              <Button variant="tinted" onClick={() => setAll(true)}>
                {t('library.searchEverything')}
              </Button>
            ) : (
              <Button variant="tinted" onClick={() => setFilter(emptyFilter)}>
                {t('library.clear')}
              </Button>
            )
          }
        >
          {all ? t('library.emptyBodyAll') : t('library.emptyBodyMine')}
        </Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
            {list.slice(0, limit).map((e) => (
              <ExerciseTile key={e.id} exercise={e} onOpen={() => navigate(`/library/${e.id}`)} />
            ))}
          </div>
          {list.length > limit && (
            <div className="mt-8 flex flex-col items-center gap-2">
              <Button variant="gray" onClick={() => setLimit((n) => n + PAGE * 2)}>
                {t('library.showMore')}
              </Button>
              <p className="text-footnote text-label2">
                {t('library.shown', { shown: fmtNum(limit), total: fmtNum(list.length) })}
              </p>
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
