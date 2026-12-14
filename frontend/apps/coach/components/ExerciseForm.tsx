import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { api } from '@shared/api'
import { cn } from '@shared/cn'
import { Button, Field, Input, Select, Sheet, Textarea } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { invalidate, paths, useEquipment, useErrorText } from '../lib/data'
import type { Exercise } from '../lib/types'
import { BODY_PARTS, TARGETS, useVocab } from '../lib/vocab'
import { youtubeId } from '../lib/youtube'

interface FormState {
  name: string
  body_part: string
  target: string
  description: string
  hockey_benefit: string
  steps: string
  video_url: string
  equipment_ids: number[]
}

const blank: FormState = {
  name: '',
  body_part: '',
  target: '',
  description: '',
  hockey_benefit: '',
  steps: '',
  video_url: '',
  equipment_ids: [],
}

/** Create or edit a custom exercise. */
export function ExerciseForm({
  open,
  exercise,
  onClose,
  onSaved,
}: {
  open: boolean
  exercise?: Exercise | null
  onClose: () => void
  onSaved: (e: Exercise) => void
}) {
  const { t } = useTranslation()
  const { toast } = useUI()
  const errorText = useErrorText()
  const v = useVocab()
  const equipment = useEquipment().data ?? []
  const [f, setF] = useState<FormState>(blank)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setF(
      exercise
        ? {
            name: exercise.name,
            body_part: exercise.body_part ?? '',
            target: exercise.target ?? '',
            description: exercise.description ?? '',
            hockey_benefit: exercise.hockey_benefit ?? '',
            steps: (exercise.steps ?? []).join('\n'),
            video_url: exercise.video_url ?? '',
            equipment_ids: (exercise.equipment ?? []).map((q) => q.id),
          }
        : blank,
    )
  }, [open, exercise])

  const set = <K extends keyof FormState>(k: K, val: FormState[K]) => setF((p) => ({ ...p, [k]: val }))
  const badVideo = f.video_url.trim() !== '' && !youtubeId(f.video_url.trim())
  const canSave = f.name.trim() !== '' && !badVideo

  const save = async () => {
    if (!canSave) return
    setSaving(true)
    const body = {
      name: f.name.trim(),
      body_part: f.body_part,
      target: f.target,
      description: f.description.trim(),
      hockey_benefit: f.hockey_benefit.trim(),
      steps: f.steps
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      video_url: f.video_url.trim(),
      // No image field in this UI; keep whatever an older version stored.
      image_url: exercise?.image_url ?? '',
      equipment_ids: f.equipment_ids,
    }
    try {
      const saved = exercise
        ? await api.coach.put<Exercise>(paths.exercise(exercise.id), body)
        : await api.coach.post<Exercise>('/api/exercises', body)
      invalidate('/api/exercises', paths.routines)
      toast(exercise ? t('form.updated') : t('form.created'), 'success')
      onSaved(saved)
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  const toggle = (id: number) =>
    set('equipment_ids', f.equipment_ids.includes(id) ? f.equipment_ids.filter((x) => x !== id) : [...f.equipment_ids, id])

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={exercise ? t('form.editTitle') : t('form.newTitle')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="goal" onClick={save} loading={saving} disabled={!canSave}>
            {t('form.save')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(ev) => {
          ev.preventDefault()
          save()
        }}
      >
        <Field label={t('form.name')}>
          {(id) => (
            <Input
              id={id}
              value={f.name}
              onChange={(ev) => set('name', ev.target.value)}
              placeholder={t('form.namePlaceholder')}
              maxLength={150}
              required
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('form.bodyPart')}>
            {(id) => (
              <Select id={id} value={f.body_part} onChange={(ev) => set('body_part', ev.target.value)}>
                <option value="">{t('form.choose')}</option>
                {Object.keys(BODY_PARTS).map((k) => (
                  <option key={k} value={k}>
                    {v.bodyPart(k)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('form.target')}>
            {(id) => (
              <Select id={id} value={f.target} onChange={(ev) => set('target', ev.target.value)}>
                <option value="">{t('form.choose')}</option>
                {Object.keys(TARGETS).map((k) => (
                  <option key={k} value={k}>
                    {v.target(k)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label={t('form.description')}>
          {(id) => (
            <Textarea
              id={id}
              rows={3}
              value={f.description}
              onChange={(ev) => set('description', ev.target.value)}
              placeholder={t('form.descriptionPlaceholder')}
            />
          )}
        </Field>
        <Field label={t('form.steps')} hint={t('form.stepsHint')}>
          {(id) => <Textarea id={id} rows={4} value={f.steps} onChange={(ev) => set('steps', ev.target.value)} />}
        </Field>
        <Field label={t('form.benefit')}>
          {(id) => (
            <Input
              id={id}
              value={f.hockey_benefit}
              onChange={(ev) => set('hockey_benefit', ev.target.value)}
              placeholder={t('form.benefitPlaceholder')}
            />
          )}
        </Field>
        <Field label={t('form.video')} hint={badVideo ? <span className="text-goal">{t('form.videoInvalid')}</span> : t('form.videoHint')}>
          {(id) => (
            <Input
              id={id}
              type="url"
              inputMode="url"
              value={f.video_url}
              onChange={(ev) => set('video_url', ev.target.value)}
              placeholder="https://www.youtube.com/watch?v=…"
              aria-invalid={badVideo}
            />
          )}
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-muted">{t('form.gear')}</legend>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {equipment.map((q) => {
              const on = f.equipment_ids.includes(q.id)
              return (
                <button
                  key={q.id}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(q.id)}
                  className={cn(
                    'flex h-10 items-center gap-2.5 border px-3 text-left text-sm transition-colors',
                    on ? 'border-ink bg-ink text-ice' : 'border-line hover:border-ink/50',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-4 w-4 shrink-0 items-center justify-center border',
                      on ? 'border-ice' : 'border-muted',
                    )}
                  >
                    {on && <Check className="h-3 w-3" strokeWidth={3} aria-hidden />}
                  </span>
                  {v.gear(q)}
                </button>
              )
            })}
          </div>
          <p className="mt-1.5 text-xs text-muted">{t('form.gearHint')}</p>
        </fieldset>
      </form>
    </Sheet>
  )
}
