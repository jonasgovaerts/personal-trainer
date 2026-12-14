import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, CloudOff, Plus, UtensilsCrossed } from 'lucide-react'
import { fmtDate, fmtNum, localDate, parseDate } from '@shared/format'
import { Button, Empty, IconButton, IconTile, PageHeader, Spinner } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { DayBoard } from '../components/DayBoard'
import { EditEntrySheet } from '../components/EditEntrySheet'
import { LogFoodSheet } from '../components/LogFoodSheet'
import { MealLog } from '../components/MealLog'
import { WaterPanel } from '../components/WaterPanel'
import { addDays, mealForTime, scale, stampFor, sum } from '../lib/calc'
import { failText, food } from '../lib/data'
import { useGoals } from '../lib/goals'
import { useBurned, useFail, useRefreshTick } from '../lib/hooks'
import { MEALS, type Entry, type EntryInput, type MealName, type PickedItem, type SavedMeal, type WaterEntry } from '../lib/types'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Whole days from `day` up to and including today. */
function daysSince(day: string, today: string): number {
  const ms = parseDate(today).getTime() - parseDate(day).getTime()
  return Math.round(ms / 86_400_000) + 1
}

export default function Today() {
  const { t } = useTranslation()
  const { toast, confirm } = useUI()
  const fail = useFail()
  const goals = useGoals()
  const tick = useRefreshTick()

  // The day comes from ?date= so a calendar cell can link to it; no date means today.
  const [params, setParams] = useSearchParams()
  const today = localDate()
  const raw = params.get('date')
  const day = raw && DATE_RE.test(raw) && raw < today ? raw : today
  const isToday = day === today
  useEffect(() => {
    if (raw !== null && raw !== day) setParams(isToday ? {} : { date: day }, { replace: true })
  }, [raw, day])
  const go = (d: string) => setParams(d >= today ? {} : { date: d })

  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [water, setWater] = useState<WaterEntry[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const dayRef = useRef(day)
  dayRef.current = day

  const load = async (quiet: boolean) => {
    const asked = day
    try {
      const [e, w] = await Promise.all([food.day(asked), food.water(asked)])
      if (dayRef.current !== asked) return
      setEntries(e)
      setWater(w)
      setLoadError(null)
    } catch (err) {
      if (dayRef.current !== asked) return
      if (quiet) {
        console.error('food: background refresh failed', err)
        return
      }
      setLoadError(failText(err, t('food.err.load'), 'load day'))
    }
  }

  useEffect(() => {
    setEntries(null)
    setWater([])
    setLoadError(null)
    load(false)
  }, [day])

  useEffect(() => {
    if (tick > 0) load(true)
  }, [tick])

  const burned = useBurned(daysSince(day, today), tick)
  const burnedToday = burned.available ? burned.byDay[day] ?? 0 : null

  // Extras for the log sheet, fetched the first time it opens.
  const [savedMeals, setSavedMeals] = useState<SavedMeal[] | null>(null)
  const [history, setHistory] = useState<Entry[]>([])
  const extrasLoaded = useRef(false)
  const loadExtras = () => {
    if (extrasLoaded.current) return
    extrasLoaded.current = true
    food
      .meals()
      .then(setSavedMeals)
      .catch((err) => {
        console.error('food: saved meals failed', err)
        setSavedMeals([])
      })
    food
      .range(addDays(today, -30), today)
      .then(setHistory)
      .catch((err) => console.error('food: history failed', err))
  }

  // Log sheet and plate.
  const [sheetOpen, setSheetOpen] = useState(false)
  const [meal, setMeal] = useState<MealName>(() => mealForTime())
  const [plate, setPlate] = useState<PickedItem[]>([])
  const openSheet = (m?: MealName) => {
    if (m) setMeal(m)
    loadExtras()
    setSheetOpen(true)
  }

  // ?log=1 (or ?log=<meal>) opens the log sheet, so other apps can link straight to it.
  useEffect(() => {
    const want = params.get('log')
    if (want === null) return
    openSheet(MEALS.includes(want as MealName) ? (want as MealName) : undefined)
    const next = new URLSearchParams(params)
    next.delete('log')
    setParams(next, { replace: true })
  }, [])

  const post = async (item: PickedItem, to: MealName, onDay: string) => {
    const body: EntryInput = { ...item, meal: to, timestamp: stampFor(onDay) }
    const created = await food.create(body)
    if (dayRef.current === onDay) setEntries((prev) => [created, ...(prev ?? [])])
    setHistory((h) => [created, ...h])
    return created
  }

  const logOne = async (item: PickedItem) => {
    try {
      await post(item, meal, day)
      toast(t('food.toast.logged', { name: item.name }), 'success')
      setSheetOpen(false)
    } catch (err) {
      fail(err, t('food.err.log'), 'log food')
      throw err
    }
  }

  const logPlate = async () => {
    const items = [...plate]
    let done = 0
    try {
      for (const item of items) {
        await post(item, meal, day)
        done++
      }
      setPlate([])
      toast(t('food.toast.plateLogged', { count: done }), 'success')
      setSheetOpen(false)
    } catch (err) {
      // Keep what didn't go through so it can be retried.
      setPlate(items.slice(done))
      fail(err, t('food.err.plate'), 'log plate')
    }
  }

  const logSaved = async (m: SavedMeal, servings: number) => {
    const factor = servings / (m.servings || 1)
    try {
      for (const item of m.items) {
        const scaled = scale(item, factor)
        await post(
          {
            barcode: item.barcode,
            name: item.name,
            type: item.type,
            portion_grams: Math.round(item.portion_grams * factor),
            calories: scaled.calories,
            protein: scaled.protein,
            carbs: scaled.carbs,
            fat: scaled.fat,
            fiber: scaled.fiber,
          },
          meal,
          day,
        )
      }
      toast(t('food.toast.mealLogged', { name: m.name }), 'success')
      setSheetOpen(false)
    } catch (err) {
      fail(err, t('food.err.log'), 'log saved meal')
    }
  }

  // Edit and delete.
  const [editing, setEditing] = useState<Entry | null>(null)
  const saveEdit = async (id: number, body: EntryInput) => {
    try {
      const updated = await food.update(id, body)
      setEntries((prev) => (prev ?? []).map((e) => (e.id === id ? updated : e)))
      toast(t('food.toast.updated'), 'success')
    } catch (err) {
      fail(err, t('food.err.update'), 'update entry')
      throw err
    }
  }

  const askDelete = (e: Entry) =>
    confirm(
      t('food.confirm.deleteBody', { name: e.name }),
      async () => {
        try {
          await food.remove(e.id)
          setEditing(null)
          setEntries((prev) => (prev ?? []).filter((x) => x.id !== e.id))
          setHistory((h) => h.filter((x) => x.id !== e.id))
          toast(t('food.toast.deleted', { name: e.name }), 'success')
        } catch (err) {
          fail(err, t('food.err.delete'), 'delete entry')
        }
      },
      { title: t('food.confirm.deleteTitle'), confirmLabel: t('common.delete'), danger: true },
    )

  // Water.
  const waterTotal = water.reduce((s, w) => s + (w.ml || 0), 0)
  const addWater = async (ml: number) => {
    const asked = day
    try {
      const w = await food.addWater(ml, stampFor(asked))
      if (dayRef.current === asked) setWater((prev) => [w, ...prev])
      toast(t('food.toast.water', { ml }), 'success')
    } catch (err) {
      fail(err, t('food.err.water'), 'log water')
    }
  }
  const undoWater = async () => {
    const latest = [...water].sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0]
    if (!latest) return
    try {
      await food.removeWater(latest.id)
      setWater((prev) => prev.filter((w) => w.id !== latest.id))
      toast(t('food.toast.waterUndone', { ml: latest.ml }), 'info')
    } catch (err) {
      fail(err, t('food.err.water'), 'undo water')
    }
  }

  const eaten = sum(entries ?? [])
  const plateKcal = sum(plate).calories

  const title = isToday
    ? t('common.today')
    : day === addDays(today, -1)
      ? t('common.yesterday')
      : day > addDays(today, -7)
        ? fmtDate(day, { weekday: 'long' })
        : fmtDate(day, { day: 'numeric', month: 'short' })

  return (
    <div className="pb-6">
      <PageHeader
        title={<span className="block truncate">{title}</span>}
        kicker={fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        actions={
          <>
            <IconButton label={t('food.day.prev')} onClick={() => go(addDays(day, -1))}>
              <ChevronLeft />
            </IconButton>
            <IconButton label={t('food.day.next')} onClick={() => go(addDays(day, 1))} disabled={isToday}>
              <ChevronRight />
            </IconButton>
            {!isToday && (
              <Button size="sm" variant="plain" onClick={() => go(today)}>
                {t('common.today')}
              </Button>
            )}
            <Button size="sm" className="ml-2 hidden md:inline-flex" icon={<Plus strokeWidth={2.5} />} onClick={() => openSheet()}>
              {t('food.logSheet.title')}
            </Button>
          </>
        }
      />

      {loadError ? (
        <Empty
          icon={<CloudOff />}
          title={t('food.err.loadTitle')}
          action={
            <Button variant="tinted" onClick={() => load(false)}>
              {t('food.retry')}
            </Button>
          }
        >
          {loadError}
        </Empty>
      ) : !entries ? (
        <Spinner />
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <DayBoard eaten={eaten} burned={burnedToday} goals={goals} />
            <WaterPanel
              total={waterTotal}
              goal={goals.water}
              canUndo={water.length > 0}
              onAdd={addWater}
              onUndo={undoWater}
            />
          </div>

          <Button size="lg" block className="mt-4 md:hidden" icon={<Plus strokeWidth={2.5} />} onClick={() => openSheet()}>
            {t('food.logSheet.title')}
          </Button>

          {plate.length > 0 && !sheetOpen && (
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-card p-4">
              <IconTile tone="move">
                <UtensilsCrossed />
              </IconTile>
              <div className="min-w-0 flex-1">
                <p className="text-body">{t('food.plate.waiting', { count: plate.length, meal: t(`food.meal.${meal}`) })}</p>
                <p className="num text-subhead text-label2">
                  {fmtNum(plateKcal)} {t('unit.kcal')}
                </p>
              </div>
              <Button size="sm" variant="plain" onClick={() => openSheet()}>
                {t('food.plate.open')}
              </Button>
              <Button size="sm" variant="tinted" onClick={logPlate}>
                {t('food.plate.log')}
              </Button>
            </div>
          )}

          <div className="mt-8">
            <MealLog entries={entries} onAdd={(m) => openSheet(m)} onEdit={setEditing} />
          </div>
        </>
      )}

      <LogFoodSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        day={day}
        isToday={isToday}
        meal={meal}
        onMeal={setMeal}
        plate={plate}
        onAddToPlate={(item) => {
          setPlate((p) => [...p, item])
          toast(t('food.toast.onPlate', { name: item.name }), 'info')
        }}
        onRemoveFromPlate={(i) => setPlate((p) => p.filter((_, j) => j !== i))}
        onClearPlate={() => setPlate([])}
        onLogPlate={logPlate}
        onLog={logOne}
        savedMeals={savedMeals}
        onLogSaved={logSaved}
        history={history}
      />
      <EditEntrySheet entry={editing} onClose={() => setEditing(null)} onSave={saveEdit} onDelete={askDelete} />
    </div>
  )
}
