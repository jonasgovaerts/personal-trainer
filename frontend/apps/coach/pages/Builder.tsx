import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Reorder, useDragControls } from 'framer-motion'
import { Menu, MinusCircle, Play, PlusCircle } from 'lucide-react'
import { api } from '@shared/api'
import { cn } from '@shared/cn'
import { Button, Empty, FieldRow, Group, PageHeader, Row, SectionTitle, Sheet, Spinner } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { anatomyLine, ExerciseThumb } from '../components/ExerciseTile'
import { FilterBar, ScopeSwitch } from '../components/Filters'
import { Stepper } from '../components/kit'
import { invalidate, paths, useErrorText, useExercises, useRoutines } from '../lib/data'
import { emptyFilter, useFilteredExercises, type ExerciseFilter } from '../lib/filter'
import { parseReps, parseRest } from '../lib/session'
import { useStartSession } from '../lib/start'
import type { Exercise, Routine } from '../lib/types'
import { useVocab } from '../lib/vocab'

interface Item {
  key: string
  exercise: Exercise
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

/** Inset separator for hand-built rows, matching the kit's Row. */
const separator =
  'after:absolute after:bottom-0 after:right-0 after:h-px after:origin-bottom after:scale-y-50 after:bg-separator last:after:hidden'

export default function Builder() {
  const { id } = useParams<{ id?: string }>()
  const routineId = id && /^\d+$/.test(id) ? Number(id) : null
  const { t } = useTranslation()
  const routines = useRoutines()

  if (id !== undefined && routineId === null) return <NotFound />
  if (routineId !== null) {
    if (routines.loading && !routines.data) return <Spinner />
    const r = routines.data?.find((x) => x.id === routineId)
    if (!r)
      return routines.error ? (
        <>
          <PageHeader title={t('builder.editTitle')} />
          <Empty title={t('common.error')} />
        </>
      ) : (
        <NotFound />
      )
    return <Editor key={r.id} routine={r} />
  }
  return <Editor key="new" />
}

function NotFound() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <>
      <PageHeader title={t('builder.editTitle')} />
      <Empty
        title={t('builder.notFoundTitle')}
        action={
          <Button variant="tinted" onClick={() => navigate('/plans')}>
            {t('builder.backToPlans')}
          </Button>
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
  const start = useStartSession()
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
    setItems((prev) => [...prev, { key: itemKey(), exercise: e, sets: 3, reps: '8-10', rest: '90s' }])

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
      navigate('/plans')
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  const startWorkout = () => {
    if (items.length === 0) {
      toast(t('builder.itemsRequired'), 'error')
      return
    }
    start(
      name.trim() || t('history.untitled'),
      items.map((it) => ({ exercise: it.exercise, sets: Math.max(1, it.sets || 1), reps: parseReps(it.reps), weight: 0, rest: it.rest })),
    )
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
          navigate('/plans')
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
          <Button variant="plain" onClick={save} loading={saving} className="font-semibold">
            {t('common.save')}
          </Button>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <Group>
            <FieldRow label={t('builder.name')}>
              {(fid, cls) => (
                <input
                  id={fid}
                  ref={nameRef}
                  className={cls}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('builder.namePlaceholder')}
                  maxLength={100}
                />
              )}
            </FieldRow>
          </Group>

          <SectionTitle
            action={
              items.length > 0 && (
                <span className="text-footnote text-label2">{t('builder.summary', { count: items.length, sets: totalSets, minutes })}</span>
              )
            }
          >
            {t('builder.order')}
          </SectionTitle>

          <div className="mb-2 overflow-hidden rounded-lg bg-card">
            {items.length > 0 && (
              <Reorder.Group axis="y" values={items} onReorder={setItems} as="ol">
                {items.map((it) => (
                  <ItemRow
                    key={it.key}
                    item={it}
                    onChange={(patch) => update(it.key, patch)}
                    onRemove={() => setItems((prev) => prev.filter((x) => x.key !== it.key))}
                    onMove={(dir) => move(it.key, dir)}
                  />
                ))}
              </Reorder.Group>
            )}
            <button
              type="button"
              onClick={() => setPicker(true)}
              className={cn(
                'relative flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left text-body text-tint transition-colors hover:bg-fill/40 active:bg-fill lg:hidden',
                items.length > 0 && 'before:absolute before:left-4 before:right-0 before:top-0 before:h-px before:origin-top before:scale-y-50 before:bg-separator',
              )}
            >
              <PlusCircle className="h-[22px] w-[22px] fill-tint text-white dark:text-card" aria-hidden />
              {t('builder.addExercise')}
            </button>
            {items.length === 0 && (
              <p className="hidden px-4 py-6 text-center text-subhead text-label2 lg:block">{t('builder.emptyBodyWide')}</p>
            )}
          </div>
          <p className="mb-7 px-4 text-footnote text-label2">
            {items.length === 0 ? t('builder.emptyBody') : t('builder.dragHint')}
          </p>

          <Button block size="lg" icon={<Play className="fill-current" />} onClick={startWorkout} disabled={items.length === 0}>
            {t('builder.start')}
          </Button>

          {routine && (
            <Group className="mt-7">
              <Row title={t('routines.deleteAction')} destructive center onClick={remove} />
            </Group>
          )}
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-14 overflow-hidden rounded-xl bg-card">
            <p className="px-4 pb-1 pt-4 text-headline">{t('builder.pickerTitle')}</p>
            <Picker onPick={add} counts={counts} height="h-[calc(100dvh-330px)]" />
          </div>
        </aside>
      </div>

      <Sheet
        open={picker}
        onClose={() => setPicker(false)}
        title={t('builder.pickerTitle')}
        trailing={
          <Button variant="plain" className="font-semibold" onClick={() => setPicker(false)}>
            {t('common.done')}
          </Button>
        }
      >
        <Picker onPick={add} counts={counts} inSheet />
      </Sheet>
    </>
  )
}

function ItemRow({
  item,
  onChange,
  onRemove,
  onMove,
}: {
  item: Item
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

  const inline =
    'num h-8 w-16 rounded-md bg-fill px-2 text-center text-body text-label focus:outline-none focus:ring-2 focus:ring-tint/40 dark:bg-[#767680]/30'

  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      className={cn('relative flex items-start gap-3 bg-card py-3 pl-2 pr-1 after:left-[52px]', separator)}
      whileDrag={{ scale: 1.02, zIndex: 10, boxShadow: '0 12px 32px rgb(0 0 0 / 0.18)', borderRadius: 12 }}
    >
      <button
        type="button"
        onClick={onRemove}
        aria-label={t('builder.remove', { name: item.exercise.name })}
        className="flex h-11 w-10 shrink-0 items-center justify-center"
      >
        <MinusCircle className="h-[22px] w-[22px] fill-red text-white dark:text-card" aria-hidden />
      </button>
      <div className="min-w-0 flex-1 pt-1">
        <div className="flex items-center gap-3">
          <ExerciseThumb exercise={item.exercise} size={40} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body">{item.exercise.name}</p>
            <p className="truncate text-footnote text-label2">{anatomyLine(item.exercise, v)}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="flex items-center gap-2">
            <span className="text-subhead text-label2">{t('builder.sets')}</span>
            <Stepper label={t('builder.sets')} value={item.sets || 1} min={1} max={20} onChange={(n) => onChange({ sets: n })} />
          </span>
          <label className="flex items-center gap-2">
            <span className="text-subhead text-label2">{t('builder.reps')}</span>
            <input value={item.reps} onChange={(e) => onChange({ reps: e.target.value })} maxLength={50} className={inline} />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-subhead text-label2">{t('builder.rest')}</span>
            <input value={item.rest} onChange={(e) => onChange({ rest: e.target.value })} maxLength={50} className={inline} />
          </label>
        </div>
      </div>
      <button
        type="button"
        onPointerDown={(e) => controls.start(e)}
        onKeyDown={onKey}
        aria-label={t('builder.dragHandle', { name: item.exercise.name })}
        title={t('builder.dragHint')}
        className="flex h-11 w-11 shrink-0 cursor-grab touch-none items-center justify-center text-label3 hover:text-label2 active:cursor-grabbing"
      >
        <Menu className="h-5 w-5" aria-hidden />
      </button>
    </Reorder.Item>
  )
}

const PICK_PAGE = 30

/** Search the library and add exercises to the routine. */
function Picker({
  onPick,
  counts,
  height,
  inSheet,
}: {
  onPick: (e: Exercise) => void
  counts: Map<number, number>
  height?: string
  inSheet?: boolean
}) {
  const { t } = useTranslation()
  const v = useVocab()
  const [all, setAll] = useState(false)
  const [filter, setFilter] = useState<ExerciseFilter>(emptyFilter)
  const [limit, setLimit] = useState(PICK_PAGE)
  const { data, loading, error } = useExercises(all)
  const list = useFilteredExercises(data, filter)

  useEffect(() => setLimit(PICK_PAGE), [filter, all])

  const rows = (
    <>
      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <p className="p-4 text-subhead text-label2">{t('library.loadErrorBody')}</p>
      ) : list.length === 0 ? (
        <p className="p-4 text-subhead text-label2">{all ? t('library.emptyBodyAll') : t('library.emptyBodyMine')}</p>
      ) : (
        list.slice(0, limit).map((e) => {
          const n = counts.get(e.id) ?? 0
          return (
            <Row
              key={e.id}
              className="after:left-[72px]"
              icon={<ExerciseThumb exercise={e} />}
              title={<span className="text-label">{e.name}</span>}
              subtitle={anatomyLine(e, v)}
              onClick={() => onPick(e)}
              chevron={false}
              accessory={
                <span className="flex shrink-0 items-center gap-1.5">
                  {n > 0 && (
                    <span className="num text-subhead font-semibold text-label2" aria-label={t('builder.inRoutine', { count: n })}>
                      ×{n}
                    </span>
                  )}
                  <PlusCircle className="h-[22px] w-[22px] fill-tint text-white dark:text-card" aria-label={t('builder.add', { name: e.name })} />
                </span>
              }
            />
          )
        })
      )}
      {list.length > limit && (
        <div className="p-3">
          <Button variant="gray" block onClick={() => setLimit((n) => n + PICK_PAGE * 2)}>
            {t('library.showMore')}
          </Button>
        </div>
      )}
    </>
  )

  return (
    <div className="flex flex-col">
      <div className={cn('space-y-3', inSheet ? 'mb-4' : 'p-4 pt-2')}>
        <FilterBar filter={filter} onChange={setFilter} list={data} onCard={!inSheet} />
        <ScopeSwitch all={all} onAll={setAll} className="w-full" />
      </div>
      {inSheet ? (
        <div className="overflow-hidden rounded-lg bg-card">{rows}</div>
      ) : (
        <div className={cn('scroll-thin overflow-y-auto border-t-[0.5px] border-separator', height)}>{rows}</div>
      )}
    </div>
  )
}
