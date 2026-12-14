import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Camera, Trash2 } from 'lucide-react'
import { api, ApiError } from '@shared/api'
import { chartChrome, useChartColors } from '@shared/chart'
import { cn } from '@shared/cn'
import { fmtDate, fmtNum } from '@shared/format'
import { useSession } from '@shared/session'
import { Button, Empty, Field, IconButton, Input, PageHeader, Panel, Select, Sheet, Spinner, Stat } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { MEASUREMENT_FIELDS, type Measurement, type MeasurementField, type Photo } from '../lib/types'

const MAX_PHOTO_BYTES = 10 << 20

export default function Body() {
  const { t } = useTranslation()
  const { profile, refreshProfile } = useSession()
  const { toast, confirm } = useUI()
  const [measurements, setMeasurements] = useState<Measurement[] | null>(null)
  const [open, setOpen] = useState(false)
  const [field, setField] = useState<MeasurementField>('weight_kg')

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
    const out: Partial<Record<MeasurementField, { value: number; prev?: number }>> = {}
    for (const f of MEASUREMENT_FIELDS) {
      const values = (measurements ?? []).filter((m) => m[f] > 0)
      if (values.length) out[f] = { value: values[0][f], prev: values[1]?.[f] }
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

  return (
    <>
      <PageHeader
        title={t('body.title')}
        actions={
          <Button variant="goal" onClick={() => setOpen(true)}>
            {t('body.log')}
          </Button>
        }
      />

      <section className="mb-6 grid grid-cols-2 border-2 border-ink bg-board sm:grid-cols-4">
        <div className="col-span-2 border-b border-line p-4 sm:border-b-0 sm:border-r">
          <Stat
            size="lg"
            label={t('body.weight')}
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
        </div>
        <div className="border-r border-line p-4">
          <Stat label={t('body.field.waist')} value={latest.waist ? fmtNum(latest.waist.value, 1) : '–'} unit="cm" sub={<Delta {...latest.waist} />} />
        </div>
        <div className="p-4">
          <Stat label={t('body.field.thigh')} value={latest.thigh ? fmtNum(latest.thigh.value, 1) : '–'} unit="cm" sub={<Delta {...latest.thigh} />} />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <Panel
          className="lg:col-span-3"
          title={t('body.trend')}
          action={
            <Select value={field} onChange={(e) => setField(e.target.value as MeasurementField)} className="h-9 w-40 text-sm">
              {MEASUREMENT_FIELDS.map((f) => (
                <option key={f} value={f}>
                  {t(`body.field.${f}`)}
                </option>
              ))}
            </Select>
          }
        >
          <TrendChart measurements={measurements ?? []} field={field} />
        </Panel>

        <Panel className="lg:col-span-2" title={t('body.history')} bodyClassName="p-0">
          {measurements === null ? (
            <Spinner className="px-4" />
          ) : measurements.length === 0 ? (
            <p className="p-4 text-sm text-muted">{t('body.empty')}</p>
          ) : (
            <ul className="scroll-thin max-h-[420px] divide-y divide-line overflow-y-auto">
              {measurements.map((m) => (
                <li key={m.id} className="group flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-display text-[15px] font-semibold uppercase">{fmtDate(m.timestamp, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</p>
                    <p className="num mt-0.5 flex flex-wrap gap-x-3 text-sm text-muted">
                      {MEASUREMENT_FIELDS.filter((f) => m[f] > 0).map((f) => (
                        <span key={f}>
                          {t(`body.field.${f}`)} <span className="text-ink">{fmtNum(m[f], 1)}</span>
                        </span>
                      ))}
                    </p>
                  </div>
                  <IconButton label={t('common.delete')} tone="danger" onClick={() => remove(m)}>
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </Panel>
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

function Delta({ value, prev }: { value?: number; prev?: number }) {
  if (value === undefined || prev === undefined) return null
  const d = value - prev
  if (Math.abs(d) < 0.05) return <span>±0</span>
  return <span className="num">{d > 0 ? '+' : '−'}{fmtNum(Math.abs(d), 1)}</span>
}

function TrendChart({ measurements, field }: { measurements: Measurement[]; field: MeasurementField }) {
  const { t } = useTranslation()
  const c = useChartColors()
  const chrome = chartChrome(c)
  const data = measurements
    .filter((m) => m[field] > 0)
    .slice()
    .reverse()
    .map((m) => ({ date: fmtDate(m.timestamp), value: m[field] }))

  if (data.length < 2) return <p className="py-12 text-sm text-muted">{t('body.trendEmpty')}</p>
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid {...chrome.grid} />
          <XAxis dataKey="date" {...chrome.axis} />
          <YAxis {...chrome.axis} domain={['dataMin - 1', 'dataMax + 1']} allowDecimals={false} />
          <Tooltip {...chrome.tooltip} />
          <Line
            type="linear"
            dataKey="value"
            name={t(`body.field.${field}`)}
            stroke={c.ink}
            strokeWidth={2}
            dot={{ r: 3, fill: c.board, stroke: c.ink, strokeWidth: 2 }}
            activeDot={{ r: 4, fill: c.goal, stroke: c.goal }}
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

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('body.log')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="goal" onClick={save} loading={saving}>
            {t('body.save')}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted">{t('body.logHint')}</p>
      <div className="grid grid-cols-2 gap-3">
        {MEASUREMENT_FIELDS.map((f) => (
          <Field key={f} label={t(`body.field.${f}`)} unit={f === 'weight_kg' ? 'kg' : 'cm'} className={f === 'weight_kg' ? 'col-span-2' : ''}>
            {(id) => (
              <Input
                id={id}
                type="number"
                inputMode="decimal"
                step="0.1"
                value={values[f] ?? ''}
                onChange={(e) => setValues((v) => ({ ...v, [f]: e.target.value }))}
                className={cn('num', f === 'weight_kg' ? 'h-14 text-3xl font-bold' : 'text-lg')}
              />
            )}
          </Field>
        ))}
      </div>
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

  return (
    <Panel
      className="mt-6"
      title={t('body.photos.title')}
      action={
        <>
          <Button size="sm" variant="line" icon={<Camera className="h-4 w-4" />} loading={uploading} onClick={() => input.current?.click()}>
            {t('body.photos.add')}
          </Button>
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
        </>
      }
    >
      {photos === null ? (
        <Spinner />
      ) : photos.length === 0 ? (
        <Empty title={t('body.photos.emptyTitle')}>{t('body.photos.empty')}</Empty>
      ) : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {photos.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setViewing(p)}
                className="group relative block aspect-[3/4] w-full overflow-hidden border border-line bg-ice"
              >
                <img src={p.url} alt={t('body.photos.alt', { date: fmtDate(p.taken_at) })} className="h-full w-full object-cover" loading="lazy" />
                <span className="num absolute inset-x-0 bottom-0 bg-sb/80 px-2 py-1 text-left text-xs font-semibold text-sb-ink">
                  {fmtDate(p.taken_at, { day: 'numeric', month: 'short', year: '2-digit' })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Sheet
        open={!!viewing}
        onClose={() => setViewing(null)}
        title={viewing ? fmtDate(viewing.taken_at, { day: 'numeric', month: 'long', year: 'numeric' }) : ''}
        footer={
          viewing && (
            <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => remove(viewing)}>
              {t('common.delete')}
            </Button>
          )
        }
      >
        {viewing && <img src={viewing.url} alt="" className="mx-auto max-h-[65dvh] w-auto" />}
      </Sheet>
    </Panel>
  )
}
