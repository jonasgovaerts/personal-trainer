import { useTranslation } from 'react-i18next'
import { Pencil, Trash2 } from 'lucide-react'
import { api } from '@shared/api'
import { Button, Sheet, Spinner, Tag } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { invalidate, paths, useErrorText, useLoad } from '../lib/data'
import type { Exercise } from '../lib/types'
import { useVocab } from '../lib/vocab'
import { BodyGlyph } from './BodyGlyph'
import { SourceTag } from './ExerciseTile'
import { VideoBlock } from './VideoBlock'

/** Everything about one exercise, fetched with its steps. */
export function ExerciseDetail({ exercise: e }: { exercise: Exercise }) {
  const { t, i18n } = useTranslation()
  const v = useVocab()
  const steps = (e.steps ?? []).filter(Boolean)
  const secondary = (e.secondary_muscles ?? []).filter(Boolean)
  const dutchText = e.source === 'hockey' && i18n.language !== 'nl'
  const englishSteps = e.source === 'library' && i18n.language === 'nl'

  return (
    <div className="space-y-5">
      <div className="flex gap-4">
        <span className="flex h-24 w-16 shrink-0 items-center justify-center border border-line bg-ice">
          <BodyGlyph part={e.body_part} className="h-20 w-12" />
        </span>
        <dl className="grid min-w-0 flex-1 grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {e.body_part && (
            <>
              <dt className="text-muted">{t('detail.bodyPart')}</dt>
              <dd className="font-medium">{v.bodyPart(e.body_part)}</dd>
            </>
          )}
          {e.target && (
            <>
              <dt className="text-muted">{t('detail.target')}</dt>
              <dd className="font-medium">{v.target(e.target)}</dd>
            </>
          )}
          {secondary.length > 0 && (
            <>
              <dt className="text-muted">{t('detail.secondary')}</dt>
              <dd>{secondary.map((m) => v.muscle(m)).join(', ')}</dd>
            </>
          )}
          <dt className="text-muted">{t('detail.gear')}</dt>
          <dd>{(e.equipment ?? []).length ? (e.equipment ?? []).map((q) => v.gear(q)).join(', ') : t('gear.bodyweight')}</dd>
        </dl>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <SourceTag source={e.source} />
      </div>

      {e.source === 'hockey' && <VideoBlock url={e.video_url} title={e.name} />}

      {e.hockey_benefit && (
        <div className="border-l-[3px] border-blueline pl-3">
          <p className="font-display text-sm font-semibold uppercase tracking-board text-blueline">{t('detail.onIce')}</p>
          <p className="mt-0.5 text-[15px]">{e.hockey_benefit}</p>
        </div>
      )}

      {e.description && <p className="whitespace-pre-line text-[15px] leading-relaxed">{e.description}</p>}
      {dutchText && (e.description || e.hockey_benefit) && <p className="text-xs text-muted">{t('detail.dutchNote')}</p>}

      {steps.length > 0 && (
        <div>
          <h3 className="rule-heading mb-3">{t('detail.steps')}</h3>
          <ol className="space-y-2.5">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-3 text-[15px] leading-snug">
                <span className="num w-5 shrink-0 text-right text-lg font-bold leading-tight text-blueline">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          {englishSteps && <p className="mt-3 text-xs text-muted">{t('detail.englishNote')}</p>}
        </div>
      )}

      {!steps.length && !e.description && !e.hockey_benefit && <p className="text-sm text-muted">{t('detail.noSteps')}</p>}
    </div>
  )
}

/** Detail sheet for the library; custom exercises can be edited or deleted. */
export function ExerciseSheet({
  id,
  onClose,
  onEdit,
  onDeleted,
}: {
  id: number | null
  onClose: () => void
  onEdit: (e: Exercise) => void
  onDeleted: () => void
}) {
  const { t } = useTranslation()
  const { toast, confirm } = useUI()
  const errorText = useErrorText()
  const { data, error, loading } = useLoad<Exercise>(id ? paths.exercise(id) : null)
  const e = data && data.id === id ? data : undefined

  const remove = (ex: Exercise) =>
    confirm(
      t('library.deleteConfirm', { name: ex.name }),
      async () => {
        try {
          await api.coach.del(paths.exercise(ex.id))
          invalidate('/api/exercises', paths.routines)
          toast(t('library.deleted'), 'success')
          onDeleted()
        } catch (err) {
          toast(errorText(err), 'error')
        }
      },
      { title: t('library.deleteTitle'), confirmLabel: t('library.deleteAction') },
    )

  return (
    <Sheet
      open={id !== null}
      onClose={onClose}
      wide
      title={e?.name ?? (error ? t('library.notFound') : t('common.loading'))}
      footer={
        e?.source === 'custom' ? (
          <>
            <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => remove(e)}>
              {t('common.delete')}
            </Button>
            <Button variant="line" icon={<Pencil className="h-4 w-4" />} onClick={() => onEdit(e)}>
              {t('common.edit')}
            </Button>
          </>
        ) : undefined
      }
    >
      {loading && !e && <Spinner />}
      {error && <p className="text-sm text-muted">{t('library.notFoundBody')}</p>}
      {e && <ExerciseDetail exercise={e} />}
      {e && e.source === 'library' && (
        <p className="mt-6 border-t border-line pt-3 text-xs text-muted">
          {t('detail.credit')} <Tag className="ml-1 h-5 text-[11px]">MIT</Tag>
        </p>
      )}
    </Sheet>
  )
}
