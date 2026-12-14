import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Reorder, useDragControls } from 'framer-motion'
import { GripVertical, Plus, Trash2 } from 'lucide-react'
import { api } from '@shared/api'
import { cn } from '@shared/cn'
import { Button, Empty, Field, IconButton, Input, PageHeader, Panel, Sheet, Spinner } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { anatomyLine } from '../components/ExerciseTile'
import { invalidate, paths, useErrorText, useExercises, useRoutines } from '../lib/data'
import { emptyFilter, useFilteredExercises, type ExerciseFilter } from '../lib/filter'
import { parseRest } from '../lib/session'
import type { Exercise, Routine } from '../lib/types'
import { useVocab } from '../lib/vocab'
import { FilterBar } from './Library'

type Picked = Pick<Exercise, 'id' | 'name' | 'body_part' | 'target' | 'source'>

interface Item {
  key: string
  exercise: Picked
  sets: number
  reps: string
  rest: string
}

let seq = 0
const itemKey = () => `i${Date.now().toString(36)}${(seq++).toString(36)}`

function fromRoutine(r: Routine): Item[] {
  return [...r.exercises]
    .sort((a, b) => a.position - b.position)
    .filter((x) => x.exercise && x.exercise.id)
    .map((x) => ({
      key: itemKey(),
      exercise: x.exercise as Exercise,
      sets: x.sets,
      reps: x.reps,
      rest: x.rest,
    }))
}

export default function Builder() {
  const { id } = useParams<{ id?: string }>()
  const routineId = id && /^\d+$/.test(id) ? Number(id) : null
  const { t } = useTranslation()
  const routines = useRoutines()

  if (id !== undefined && routineId === null) return <NotFound />
  if (routineId !== null) {
    if (routines.loading && !routines.data) return <Spinner />
    const r = routines.data?.find((x) => x.id === routineId)
    if (!r) return routines.error ? <p className="text-sm text-muted">{t('common.error')}</p> : <NotFound />
    return <Editor key={r.id} routine={r} />
  }
  return <Editor key="new" />
}

function NotFound() {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader title={t('builder.editTitle')} />
      <Empty
        title={t('builder.notFoundTitle')}
        action={
          <Link to="/" className="font-display text-[15px] font-semibold uppercase tracking-board text-blueline hover:underline">
            {t('builder.backToPlans')}
          </Link>
        }
      >
        {t('builder.notFoundBody')}
      </Empty>
    </>
  )
}

function Editor({ routine }: { routine?: Routine }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { toast, confirm } = useUI()
  const errorText = useErrorText()
  const [name, setName] = useState(routine?.name ?? '')
  const [items, setItems] = useState<Item[]>(() => (routine ? fromRoutine(routine) : []))
  const [saving, setSaving] = useState(false)
  const [picker, setPicker] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  const counts = useMemo(() => {
    const m = new Map<number, number>()
    for (const it of items) m.set(it.exercise.id, (m.get(it.exercise.id) ?? 0) + 1)
    return m
  }, [items])

  const totalSets = items.reduce((n, it) => n + (it.sets || 0), 0)
  // Roughly 40 s under load per set plus the rest after it.
  const minutes = Math.round(items.reduce((n, it) => n + (it.sets || 0) * (40 + parseRest(it.rest)), 0) / 60)

  const add = (e: Exercise) =>
    setItems((prev) => [
      ...prev,
      {
        key: itemKey(),
        exercise: { id: e.id, name: e.name, body_part: e.body_part, target: e.target, source: e.source },
        sets: 3,
        reps: '8-10',
        rest: '90s',
      },
    ])

  const update = (key: string, patch: Partial<Item>) =>
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)))

  const move = (key: string, dir: -1 | 1) =>
    setItems((prev) => {
      const i = prev.findIndex((it) => it.key === key)
      const j = i + dir
      if (i < 0 || j < 0 || j >= prev.length) return prev
      const next = [...prev]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })

  const save = async () => {
    if (!name.trim()) {
      toast(t('builder.nameRequired'), 'error')
      nameRef.current?.focus()
      return
    }
    if (items.length === 0) {
      toast(t('builder.itemsRequired'), 'error')
      return
    }
    setSaving(true)
    const body = {
      name: name.trim(),
      exercises: items.map((it, position) => ({
        exercise_id: it.exercise.id,
        sets: Math.max(1, it.sets || 1),
        reps: it.reps.trim(),
        rest: it.rest.trim(),
        position,
      })),
    }
    try {
      if (routine) await api.coach.put(`/api/routines/${routine.id}`, body)
      else await api.coach.post(paths.routines, body)
      invalidate(paths.routines)
      toast(t('builder.saved'), 'success')
      navigate('/')
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  const remove = () =>
    routine &&
    confirm(
      t('routines.deleteConfirm', { name: routine.name }),
      async () => {
        try {
          await api.coach.del(`/api/routines/${routine.id}`)
          invalidate(paths.routines)
          toast(t('routines.deleted'), 'success')
          navigate('/')
        } catch (err) {
          toast(errorText(err), 'error')
        }
      },
      { title: t('routines.deleteTitle'), confirmLabel: t('routines.deleteAction') },
    )

  return (
    <>
      <PageHeader
        title={routine ? t('builder.editTitle') : t('builder.newTitle')}
        actions={
          <>
            {routine && (
              <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={remove}>
                {t('common.delete')}
              </Button>
            )}
            <Button variant="goal" onClick={save} loading={saving}>
              {t('builder.save')}
            </Button>
          </>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <Field label={t('builder.name')}>
            {(fid) => (
              <Input
                id={fid}
                ref={nameRef}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('builder.namePlaceholder')}
                maxLength={100}
                className="h-14 font-display text-[26px] font-bold uppercase placeholder:normal-case placeholder:font-sans placeholder:text-base placeholder:font-normal"
              />
            )}
          </Field>

          <div className="mb-3 mt-6 flex items-baseline justify-between gap-3 border-b-2 border-ink pb-2">
            <h2 className="font-display text-xl font-bold uppercase">{t('builder.order')}</h2>
            {items.length > 0 && (
              <p className="num text-[15px] text-muted">
                {t('builder.summary', { count: items.length, sets: totalSets, minutes })}
              </p>
            )}
          </div>

          {items.length === 0 ? (
            <Empty title={t('builder.emptyTitle')}>{t('builder.emptyBody')}</Empty>
          ) : (
            <Reorder.Group axis="y" values={items} onReorder={setItems} as="ol" className="space-y-2">
              {items.map((it, i) => (
                <Row
                  key={it.key}
                  item={it}
                  index={i}
                  onChange={(patch) => update(it.key, patch)}
                  onRemove={() => setItems((prev) => prev.filter((x) => x.key !== it.key))}
                  onMove={(dir) => move(it.key, dir)}
                />
              ))}
            </Reorder.Group>
          )}

          <Button
            variant="line"
            className="mt-4 w-full lg:hidden"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => setPicker(true)}
          >
            {t('builder.addExercise')}
          </Button>
        </div>

        <aside className="hidden lg:block">
          <Panel title={t('builder.pickerTitle')} className="sticky top-[84px]" bodyClassName="p-0">
            <Picker onPick={add} counts={counts} height="h-[calc(100dvh-300px)]" />
          </Panel>
        </aside>
      </div>

      <Sheet open={picker} onClose={() => setPicker(false)} title={t('builder.pickerTitle')}>
        <div className="-mx-5 -my-4">
          <Picker onPick={add} counts={counts} />
        </div>
      </Sheet>
    </>
  )
}

function Row({
  item,
  index,
  onChange,
  onRemove,
  onMove,
}: {
  item: Item
  index: number
  onChange: (patch: Partial<Item>) => void
  onRemove: () => void
  onMove: (dir: -1 | 1) => void
}) {
  const { t } = useTranslation()
  const v = useVocab()
  const controls = useDragControls()

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      onMove(-1)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      onMove(1)
    }
  }

  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      className="relative flex items-stretch border border-line bg-board"
      whileDrag={{ scale: 1.01, boxShadow: '0 8px 24px -12px rgb(var(--ink) / 0.35)' }}
    >
      {item.exercise.source === 'hockey' && <span className="absolute inset-y-0 left-0 w-[3px] bg-blueline" aria-hidden />}
      <button
        type="button"
        onPointerDown={(e) => controls.start(e)}
        onKeyDown={onKey}
        aria-label={t('builder.dragHandle', { name: item.exercise.name })}
        title={t('builder.dragHint')}
        className="flex w-10 shrink-0 cursor-grab touch-none flex-col items-center justify-center gap-1 border-r border-line text-muted hover:text-ink active:cursor-grabbing"
      >
        <span className="num text-xl font-bold leading-none text-ink">{index + 1}</span>
        <GripVertical className="h-4 w-4" aria-hidden />
      </button>
      <div className="min-w-0 flex-1 p-3">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg font-semibold uppercase leading-tight">{item.exercise.name}</p>
            <p className="truncate text-[13px] text-muted">{anatomyLine(item.exercise, v)}</p>
          </div>
          <IconButton label={t('builder.remove', { name: item.exercise.name })} tone="danger" onClick={onRemove} className="-mr-1 -mt-1">
            <Trash2 className="h-4 w-4" />
          </IconButton>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:max-w-sm">
          <Field label={t('builder.sets')}>
            {(fid) => (
              <Input
                id={fid}
                type="number"
                inputMode="numeric"
                min={1}
                max={20}
                value={item.sets || ''}
                onChange={(e) => onChange({ sets: Math.min(20, parseInt(e.target.value, 10) || 0) })}
                className="num h-10 text-center text-lg"
              />
            )}
          </Field>
          <Field label={t('builder.reps')}>
            {(fid) => (
              <Input
                id={fid}
                value={item.reps}
                onChange={(e) => onChange({ reps: e.target.value })}
                maxLength={50}
                className="num h-10 text-center text-lg"
              />
            )}
          </Field>
          <Field label={t('builder.rest')}>
            {(fid) => (
              <Input
                id={fid}
                value={item.rest}
                onChange={(e) => onChange({ rest: e.target.value })}
                maxLength={50}
                className="num h-10 text-center text-lg"
              />
            )}
          </Field>
        </div>
      </div>
    </Reorder.Item>
  )
}

const PICK_PAGE = 30

/** Search the library and add exercises to the routine. */
function Picker({ onPick, counts, height }: { onPick: (e: Exercise) => void; counts: Map<number, number>; height?: string }) {
  const { t } = useTranslation()
  const v = useVocab()
  const [all, setAll] = useState(false)
  const [filter, setFilter] = useState<ExerciseFilter>(emptyFilter)
  const [limit, setLimit] = useState(PICK_PAGE)
  const { data, loading, error } = useExercises(all)
  const list = useFilteredExercises(data, filter)

  useEffect(() => setLimit(PICK_PAGE), [filter, all])

  return (
    <div className="flex flex-col">
      <div className="border-b border-line p-4">
        <FilterBar filter={filter} onChange={setFilter} list={data} all={all} onAll={setAll} compact />
      </div>
      <div className={cn('scroll-thin overflow-y-auto', height)}>
        {loading && !data ? (
          <Spinner className="px-4" />
        ) : error ? (
          <p className="p-4 text-sm text-muted">{t('library.loadErrorBody')}</p>
        ) : list.length === 0 ? (
          <p className="p-4 text-sm text-muted">{all ? t('library.emptyBodyAll') : t('library.emptyBodyMine')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {list.slice(0, limit).map((e) => {
              const n = counts.get(e.id) ?? 0
              return (
                <li key={e.id} className="relative flex items-center gap-2 py-2 pl-4 pr-2">
                  {e.source === 'hockey' && <span className="absolute inset-y-0 left-0 w-[3px] bg-blueline" aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-[17px] font-semibold uppercase leading-tight">{e.name}</p>
                    <p className="truncate text-xs text-muted">{anatomyLine(e, v)}</p>
                  </div>
                  {n > 0 && (
                    <span className="num text-sm font-semibold text-blueline" aria-label={t('builder.inRoutine', { count: n })}>
                      ×{n}
                    </span>
                  )}
                  <IconButton label={t('builder.add', { name: e.name })} onClick={() => onPick(e)} className="border-line text-ink">
                    <Plus className="h-4 w-4" />
                  </IconButton>
                </li>
              )
            })}
          </ul>
        )}
        {list.length > limit && (
          <div className="p-4">
            <Button variant="ghost" className="w-full" onClick={() => setLimit((n) => n + PICK_PAGE * 2)}>
              {t('library.showMore')}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
