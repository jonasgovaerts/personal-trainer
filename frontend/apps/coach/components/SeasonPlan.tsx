// The hockey season sheet: one week that repeats until the season ends, saved as an
// event with all its sessions (POST /api/events, no AI).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '@shared/api'
import { cn } from '@shared/cn'
import { Button, FieldRow, Group, Row, Sheet, Toggle } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { paths, useErrorText, useRoutines, useTrainingSummary } from '../lib/data'
import { proposeSeason, SEASON_DAYS, seasonSessions, type Season, type SeasonDay } from '../lib/season'
import type { TrainingEvent } from '../lib/types'

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

export function SeasonSheet({ open, current, onClose, onSaved }: { open: boolean; current: TrainingEvent[]; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation()
  const { toast } = useUI()
  const errorText = useErrorText()
  const routines = useRoutines()
  const zones = useTrainingSummary().data?.pace_zones
  const [s, setSeason] = useState<Season>(() => proposeSeason())
  const [replace, setReplace] = useState(true)
  const [busy, setBusy] = useState(false)

  const set = (part: Partial<Season>) => setSeason({ ...s, ...part })
  const valid = s.start && s.end && s.end >= s.start && s.name.trim() !== ''
  const sessions = valid ? seasonSessions(s, zones) : []
  const count = sessions.filter((x) => x.sport !== 'rest').length

  const save = async () => {
    setBusy(true)
    try {
      await api.coach.post(paths.events, { name: s.name.trim(), date: s.end, sport: 'hockey', distance_km: 0, goal: '', sessions })
      // The old season only goes once the new one is saved.
      if (replace) for (const e of current) await api.coach.del(paths.event(e.id))
      toast(t('event.saved', { count: sessions.length }), 'success')
      onSaved()
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const minutes = (label: string, value: number, on: (n: number) => void) => (
    <FieldRow label={label} unit={t('season.minutes')}>
      {(id, cls) => (
        <input
          id={id}
          inputMode="numeric"
          value={value || ''}
          onChange={(e) => on(Math.min(300, Number(e.target.value.replace(/\D/g, '').slice(0, 3))))}
          className={cn(cls, 'num')}
        />
      )}
    </FieldRow>
  )

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('season.title')}
      wide
      footer={
        <Button block onClick={save} loading={busy} disabled={busy || !valid || count === 0}>
          {t('season.save', { count })}
        </Button>
      }
    >
      <Group>
        <FieldRow label={t('season.name')}>
          {(id, cls) => <input id={id} value={s.name} onChange={(e) => set({ name: e.target.value.slice(0, 100) })} className={cls} />}
        </FieldRow>
        <FieldRow label={t('season.from')}>
          {(id, cls) => <input id={id} type="date" value={s.start} onChange={(e) => set({ start: e.target.value })} className={cls} />}
        </FieldRow>
        <FieldRow label={t('season.until')}>
          {(id, cls) => <input id={id} type="date" min={s.start} value={s.end} onChange={(e) => set({ end: e.target.value })} className={cls} />}
        </FieldRow>
      </Group>
      <Group header={t('season.week')} footer={t('season.choiceHint')}>
        {DAYS.map((d, i) => (
          <FieldRow key={d} label={t(`event.day.${d}`)}>
            {(id, cls) => (
              <select id={id} value={s.days[i]} onChange={(e) => set({ days: s.days.map((x, k) => (k === i ? (e.target.value as SeasonDay) : x)) })} className={cls}>
                {SEASON_DAYS.map((x) => (
                  <option key={x} value={x}>
                    {t(`season.day.${x}`)}
                  </option>
                ))}
              </select>
            )}
          </FieldRow>
        ))}
      </Group>
      <Group header={t('season.howLong')}>
        {s.days.includes('strength') && minutes(t('season.day.strength'), s.strengthMin, (n) => set({ strengthMin: n }))}
        {s.days.includes('strength') && (routines.data?.length ?? 0) > 0 && (
          <FieldRow label={t('season.routine')}>
            {(id, cls) => (
              <select id={id} value={s.routineId ?? ''} onChange={(e) => set({ routineId: e.target.value ? Number(e.target.value) : null })} className={cls}>
                <option value="">{t('season.noRoutine')}</option>
                {routines.data?.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </FieldRow>
        )}
        {s.days.includes('practice') && minutes(t('season.day.practice'), s.practiceMin, (n) => set({ practiceMin: n }))}
        {s.days.includes('run') && (
          <FieldRow label={t('season.day.run')} unit={t('planWeek.distanceUnit')}>
            {(id, cls) => (
              <input
                id={id}
                type="number"
                min={1}
                max={50}
                step={0.5}
                value={s.runKm}
                onChange={(e) => set({ runKm: Math.min(50, Math.max(0, Number(e.target.value))) })}
                className={cn(cls, 'num')}
              />
            )}
          </FieldRow>
        )}
      </Group>
      {current.length > 0 && (
        <Group footer={t('season.replaceHint')}>
          <Row title={t('season.replace', { name: current.map((e) => e.name).join(', ') })} accessory={<Toggle checked={replace} onChange={setReplace} label={t('season.replace', { name: '' })} />} />
        </Group>
      )}
    </Sheet>
  )
}
