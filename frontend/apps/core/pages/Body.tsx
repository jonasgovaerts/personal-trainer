import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Camera, ChevronsUpDown, ImagePlus, LineChart as LineChartIcon, Plus, Ruler, Scale, Trash2 } from 'lucide-react'
import { api, ApiError } from '@shared/api'
import { chartChrome, useChartColors } from '@shared/chart'
import { fmtDate, fmtNum } from '@shared/format'
import { useSession } from '@shared/session'
import { Button, Card, Empty, FieldRow, Group, IconButton, PageHeader, Row, SectionTitle, Sheet, Spinner, Stat } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { MEASUREMENT_FIELDS, type Measurement, type MeasurementField, type Photo } from '../lib/types'

const MAX_PHOTO_BYTES = 10 << 20
const HISTORY_ROWS = 8

const unitOf = (f: MeasurementField) => (f === 'weight_kg' ? 'kg' : 'cm')

export default function Body() {
  const { t } = useTranslation()
  const { profile, refreshProfile } = useSession()
  const { toast, confirm } = useUI()
  const [measurements, setMeasurements] = useState<Measurement[] | null>(null)
  const [open, setOpen] = useState(false)
  const [field, setField] = useState<MeasurementField>('weight_kg')
  const [showAll, setShowAll] = useState(false)

  const load = () =>
    api.core
      .get<Measurement[]>('/api/measurements')
      .then((d) => setMeasurements(d ?? []))
      .catch((err) => {
        console.error(err)
        setMeasurements([])
        toast(t('common.error'), 'error')
      })

  useEffect(() => {
    load()
  }, [])

  const latest = useMemo(() => {
    const out: Partial<Record<MeasurementField, { value: number; prev?: number; date: string }>> = {}
    for (const f of MEASUREMENT_FIELDS) {
      const values = (measurements ?? []).filter((m) => m[f] > 0)
      if (values.length) out[f] = { value: values[0][f], prev: values[1]?.[f], date: values[0].timestamp }
    }
    return out
  }, [measurements])

  const remove = (m: Measurement) =>
    confirm(
      t('body.deleteEntry', { date: fmtDate(m.timestamp, { day: 'numeric', month: 'long' }) }),
      async () => {
        try {
          await api.core.del(`/api/measurements/${m.id}`)
          setMeasurements((prev) => (prev ?? []).filter((x) => x.id !== m.id))
          toast(t('common.deleted'), 'success')
        } catch (err) {
          console.error(err)
          toast(t('common.error'), 'error')
        }
      },
      { confirmLabel: t('common.delete') },
    )

  const weight = latest.weight_kg?.value ?? profile.current_weight
  const toGo = profile.target_weight ? weight - profile.target_weight : 0
  const measured = MEASUREMENT_FIELDS.filter((f) => f !== 'weight_kg' && latest[f])
  const charted = MEASUREMENT_FIELDS.filter((f) => f === 'weight_kg' || latest[f])
  const rows = showAll ? measurements ?? [] : (measurements ?? []).slice(0, HISTORY_ROWS)

  return (
    <>
      <PageHeader
        title={t('body.title')}
        actions={
          <Button size="sm" icon={<Plus />} onClick={() => setOpen(true)}>
            {t('body.add')}
          </Button>
        }
      />

      {/* Latest values, Health-style. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card
          className="col-span-2"
          title={t('body.field.weight_kg')}
          icon={<Scale />}
          tone="purple"
          meta={latest.weight_kg ? fmtDate(latest.weight_kg.date) : undefined}
        >
          <Stat
            size="lg"
            value={weight ? fmtNum(weight, 1) : '–'}
            unit="kg"
            sub={
              profile.target_weight
                ? Math.abs(toGo) < 0.05
                  ? t('body.atTarget')
                  : t('body.toTarget', { kg: fmtNum(Math.abs(toGo), 1), target: fmtNum(profile.target_weight, 1) })
                : undefined
            }
          />
        </Card>
        {measured.map((f) => {
          const l = latest[f]!
          return (
            <Card key={f} title={t(`body.field.${f}`)} icon={<Ruler />} tone="purple" meta={fmtDate(l.date)}>
              <Stat value={fmtNum(l.value, 1)} unit="cm" sub={<Delta value={l.value} prev={l.prev} unit="cm" />} />
            </Card>
          )
        })}
      </div>

      <div className="mt-8 grid gap-x-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <SectionTitle className="!mt-0">{t('body.trend')}</SectionTitle>
          <Card
            className="mb-7"
            title={t(`body.field.${field}`)}
            icon={<LineChartIcon />}
            tone="purple"
            action={
              charted.length > 1 && (
                <label className="relative flex items-center">
                  <span className="sr-only">{t('body.chooseField')}</span>
                  <select
                    value={field}
                    onChange={(e) => setField(e.target.value as MeasurementField)}
                    className="h-8 cursor-pointer appearance-none rounded-full bg-transparent pl-3 pr-7 text-subhead text-tint hover:bg-tint/10 focus:outline-none"
                  >
                    {charted.map((f) => (
                      <option key={f} value={f}>
                        {t(`body.field.${f}`)}
                      </option>
                    ))}
                  </select>
                  <ChevronsUpDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-tint" aria-hidden />
                </label>
              )
            }
          >
            <TrendChart measurements={measurements ?? []} field={field} target={field === 'weight_kg' ? profile.target_weight : 0} />
          </Card>
        </div>

        <div className="lg:col-span-2">
          <SectionTitle className="!mt-0">{t('body.history')}</SectionTitle>
          {measurements === null ? (
            <Spinner />
          ) : measurements.length === 0 ? (
            <Card>
              <Empty
                className="py-6"
                icon={<Scale />}
                title={t('body.emptyTitle')}
                action={
                  <Button variant="tinted" size="sm" onClick={() => setOpen(true)}>
                    {t('body.add')}
                  </Button>
                }
              >
                {t('body.empty')}
              </Empty>
            </Card>
          ) : (
            <Group>
              {rows.map((m) => (
                <Row
                  key={m.id}
                  title={fmtDate(m.timestamp, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                  subtitle={
                    <span className="num">
                      {MEASUREMENT_FIELDS.filter((f) => m[f] > 0)
                        .map((f) => `${t(`body.field.${f}`)} ${fmtNum(m[f], 1)} ${unitOf(f)}`)
                        .join(', ')}
                    </span>
                  }
                  accessory={
                    <IconButton label={t('common.delete')} tone="red" className="-mr-2" onClick={() => remove(m)}>
                      <Trash2 />
                    </IconButton>
                  }
                />
              ))}
              {measurements.length > HISTORY_ROWS && (
                <Row
                  title={showAll ? t('body.showLess') : t('body.showAll', { count: measurements.length })}
                  onClick={() => setShowAll((s) => !s)}
                />
              )}
            </Group>
          )}
        </div>
      </div>

      <Photos />

      <MeasurementSheet
        open={open}
        onClose={() => setOpen(false)}
        onSaved={(m) => {
          setMeasurements((prev) => [m, ...(prev ?? [])])
          if (m.weight_kg > 0) refreshProfile()
        }}
      />
    </>
  )
}

function Delta({ value, prev, unit }: { value?: number; prev?: number; unit: string }) {
  const { t } = useTranslation()
  if (value === undefined || prev === undefined) return null
  const d = value - prev
  const text = Math.abs(d) < 0.05 ? '±0' : `${d > 0 ? '+' : '−'}${fmtNum(Math.abs(d), 1)}`
  return <span className="num">{t('body.sinceLast', { delta: `${text} ${unit}` })}</span>
}

function TrendChart({ measurements, field, target }: { measurements: Measurement[]; field: MeasurementField; target: number }) {
  const { t } = useTranslation()
  const c = useChartColors()
  const ch = chartChrome(c)
  const unit = unitOf(field)
  const data = measurements
    .filter((m) => m[field] > 0)
    .slice()
    .reverse()
    .map((m) => ({ date: fmtDate(m.timestamp), value: m[field] }))

  if (data.length < 2) return <p className="py-14 text-center text-subhead text-label2">{t('body.trendEmpty')}</p>
  return (
    <div className="-ml-2 h-60">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid {...ch.grid} />
          <XAxis dataKey="date" {...ch.axis} minTickGap={24} />
          <YAxis {...ch.axis} domain={['dataMin - 1', 'dataMax + 1']} allowDecimals={false} width={44} />
          <Tooltip {...ch.tooltip} formatter={(v: number) => [`${fmtNum(v, 1)} ${unit}`, t(`body.field.${field}`)]} />
          {target > 0 && <ReferenceLine y={target} stroke={c.label3} strokeDasharray="4 4" ifOverflow="extendDomain" />}
          <Line
            type="monotone"
            dataKey="value"
            stroke={c.purple}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: c.purple, stroke: c.card, strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

function MeasurementSheet({
  open,
  onClose,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  onSaved: (m: Measurement) => void
}) {
  const { t } = useTranslation()
  const { toast } = useUI()
  const [values, setValues] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const save = async () => {
    const payload: Record<string, number> = {}
    let any = false
    for (const f of MEASUREMENT_FIELDS) {
      const v = parseFloat(values[f] ?? '')
      payload[f] = Number.isFinite(v) && v > 0 ? v : 0
      if (payload[f] > 0) any = true
    }
    if (!any) {
      toast(t('body.needOne'), 'error')
      return
    }
    setSaving(true)
    try {
      const saved = await api.core.post<Measurement>('/api/measurements', payload)
      onSaved(saved)
      setValues({})
      onClose()
      toast(t('body.saved'), 'success')
    } catch (err) {
      console.error(err)
      toast(err instanceof ApiError ? err.message : t('common.error'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const fieldRow = (f: MeasurementField) => (
    <FieldRow key={f} label={t(`body.field.${f}`)} unit={unitOf(f)}>
      {(id, cls) => (
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step="0.1"
          placeholder="0"
          value={values[f] ?? ''}
          onChange={(e) => setValues((v) => ({ ...v, [f]: e.target.value }))}
          className={`${cls} num`}
        />
      )}
    </FieldRow>
  )

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('body.sheetTitle')}
      trailing={
        <Button variant="plain" onClick={save} loading={saving}>
          {t('common.add')}
        </Button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Group>{fieldRow('weight_kg')}</Group>
        <Group header={t('body.circumference')} footer={t('body.logHint')}>
          {MEASUREMENT_FIELDS.filter((f) => f !== 'weight_kg').map(fieldRow)}
        </Group>
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Sheet>
  )
}

function Photos() {
  const { t } = useTranslation()
  const { toast, confirm } = useUI()
  const [photos, setPhotos] = useState<Photo[] | null>(null)
  const [available, setAvailable] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [viewing, setViewing] = useState<Photo | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const load = () =>
    api.core
      .get<Photo[]>('/api/photos')
      .then((d) => setPhotos(d ?? []))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 503) setAvailable(false)
        else console.error(err)
        setPhotos([])
      })

  useEffect(() => {
    load()
  }, [])

  // Security: user-supplied file. Checked client-side for type and size; the
  // server validates again and stores it privately (presigned URLs on read).
  const upload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast(t('body.photos.notImage'), 'error')
      return
    }
    if (file.size > MAX_PHOTO_BYTES) {
      toast(t('body.photos.tooBig'), 'error')
      return
    }
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('image', file)
      await api.core.post('/api/photos', fd)
      toast(t('body.photos.uploaded'), 'success')
      load()
    } catch (err) {
      console.error(err)
      toast(err instanceof ApiError ? err.message : t('common.error'), 'error')
    } finally {
      setUploading(false)
    }
  }

  const remove = (p: Photo) =>
    confirm(
      t('body.photos.deleteConfirm'),
      async () => {
        try {
          await api.core.del(`/api/photos/${p.id}`)
          setPhotos((prev) => (prev ?? []).filter((x) => x.id !== p.id))
          setViewing(null)
          toast(t('common.deleted'), 'success')
        } catch (err) {
          console.error(err)
          toast(t('common.error'), 'error')
        }
      },
      { confirmLabel: t('common.delete') },
    )

  if (!available) return null

  const pick = () => input.current?.click()

  return (
    <section>
      <SectionTitle
        className="!mt-2"
        action={
          photos && photos.length > 0 ? (
            <Button variant="plain" size="sm" icon={<Camera />} loading={uploading} onClick={pick} className="-mr-3">
              {t('body.photos.add')}
            </Button>
          ) : undefined
        }
      >
        {t('body.photos.title')}
      </SectionTitle>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) upload(f)
          e.target.value = ''
        }}
      />
      {photos === null ? (
        <Spinner />
      ) : photos.length === 0 ? (
        <Card>
          <Empty
            className="py-6"
            icon={<ImagePlus />}
            title={t('body.photos.emptyTitle')}
            action={
              <Button variant="tinted" size="sm" icon={<Camera />} loading={uploading} onClick={pick}>
                {t('body.photos.add')}
              </Button>
            }
          >
            {t('body.photos.empty')}
          </Empty>
        </Card>
      ) : (
        <ul className="grid grid-cols-3 gap-[3px] overflow-hidden rounded-lg sm:grid-cols-4 lg:grid-cols-6">
          {photos.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setViewing(p)}
                className="relative block aspect-[3/4] w-full overflow-hidden bg-fill transition-opacity hover:opacity-90"
                aria-label={t('body.photos.alt', { date: fmtDate(p.taken_at, { day: 'numeric', month: 'long', year: 'numeric' }) })}
              >
                <img src={p.url} alt="" className="h-full w-full object-cover" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Sheet
        open={!!viewing}
        onClose={() => setViewing(null)}
        title={viewing ? fmtDate(viewing.taken_at, { day: 'numeric', month: 'long', year: 'numeric' }) : ''}
        trailing={
          viewing && (
            <IconButton label={t('common.delete')} tone="red" onClick={() => remove(viewing)}>
              <Trash2 />
            </IconButton>
          )
        }
      >
        {viewing && (
          <img
            src={viewing.url}
            alt={t('body.photos.alt', { date: fmtDate(viewing.taken_at, { day: 'numeric', month: 'long', year: 'numeric' }) })}
            className="mx-auto max-h-[70dvh] w-auto rounded-lg"
          />
        )}
      </Sheet>
    </section>
  )
}
