import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { api } from '@shared/api'
import { Button, FieldRow, Group, Row, Sheet } from '@shared/ui'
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

/** Borderless multi-line field that sits inside a Group. */
const area =
  'block w-full resize-none bg-transparent px-4 py-3 text-body text-label placeholder:text-label3 focus:outline-none'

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
      trailing={
        <Button variant="plain" onClick={save} loading={saving} disabled={!canSave}>
          {exercise ? t('common.save') : t('common.add')}
        </Button>
      }
    >
      <form
        onSubmit={(ev) => {
          ev.preventDefault()
          save()
        }}
      >
        <Group>
          <FieldRow label={t('form.name')}>
            {(id, cls) => (
              <input
                id={id}
                className={cls}
                value={f.name}
                onChange={(ev) => set('name', ev.target.value)}
                placeholder={t('form.namePlaceholder')}
                maxLength={150}
                required
              />
            )}
          </FieldRow>
          <FieldRow label={t('form.bodyPart')}>
            {(id, cls) => (
              <select id={id} className={cls} value={f.body_part} onChange={(ev) => set('body_part', ev.target.value)} dir="rtl">
                <option value="">{t('form.choose')}</option>
                {Object.keys(BODY_PARTS).map((k) => (
                  <option key={k} value={k}>
                    {v.bodyPart(k)}
                  </option>
                ))}
              </select>
            )}
          </FieldRow>
          <FieldRow label={t('form.target')}>
            {(id, cls) => (
              <select id={id} className={cls} value={f.target} onChange={(ev) => set('target', ev.target.value)} dir="rtl">
                <option value="">{t('form.choose')}</option>
                {Object.keys(TARGETS).map((k) => (
                  <option key={k} value={k}>
                    {v.target(k)}
                  </option>
                ))}
              </select>
            )}
          </FieldRow>
        </Group>

        <Group header={t('form.description')}>
          <textarea
            aria-label={t('form.description')}
            rows={3}
            className={area}
            value={f.description}
            onChange={(ev) => set('description', ev.target.value)}
            placeholder={t('form.descriptionPlaceholder')}
          />
        </Group>

        <Group header={t('form.steps')} footer={t('form.stepsHint')}>
          <textarea
            aria-label={t('form.steps')}
            rows={4}
            className={area}
            value={f.steps}
            onChange={(ev) => set('steps', ev.target.value)}
          />
        </Group>

        <Group header={t('form.benefit')}>
          <textarea
            aria-label={t('form.benefit')}
            rows={2}
            className={area}
            value={f.hockey_benefit}
            onChange={(ev) => set('hockey_benefit', ev.target.value)}
            placeholder={t('form.benefitPlaceholder')}
          />
        </Group>

        <Group
          footer={badVideo ? <span className="text-red">{t('form.videoInvalid')}</span> : t('form.videoHint')}
        >
          <FieldRow label={t('form.video')}>
            {(id, cls) => (
              <input
                id={id}
                className={cls}
                type="url"
                inputMode="url"
                value={f.video_url}
                onChange={(ev) => set('video_url', ev.target.value)}
                placeholder="youtube.com/watch?v=…"
                aria-invalid={badVideo}
              />
            )}
          </FieldRow>
        </Group>

        <Group header={t('form.gear')} footer={t('form.gearHint')}>
          {equipment.map((q) => {
            const on = f.equipment_ids.includes(q.id)
            return (
              <Row
                key={q.id}
                title={<span className="text-label">{v.gear(q)}</span>}
                onClick={() => toggle(q.id)}
                chevron={false}
                accessory={
                  <Check
                    className={on ? 'h-5 w-5 text-tint' : 'h-5 w-5 text-transparent'}
                    strokeWidth={2.75}
                    aria-label={on ? t('form.selected') : undefined}
                  />
                }
              />
            )
          })}
        </Group>
      </form>
    </Sheet>
  )
}
