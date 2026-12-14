import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '@shared/api'
import { Button, Empty, Group, Row, Sheet, Spinner } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { invalidate, paths, useErrorText, useLoad } from '../lib/data'
import type { Exercise } from '../lib/types'
import { useVocab } from '../lib/vocab'
import { youtubeId } from '../lib/youtube'
import { anatomyLine, ExerciseMedia, SourceTag } from './ExerciseTile'
import { VideoBlock } from './VideoBlock'

/** A label/value row whose value may wrap onto more lines (Row truncates). */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="relative flex min-h-11 items-start gap-4 px-4 py-[11px] after:absolute after:bottom-0 after:left-4 after:right-0 after:h-px after:origin-bottom after:scale-y-50 after:bg-separator last:after:hidden">
      <span className="shrink-0 text-body">{label}</span>
      <span className="min-w-0 flex-1 text-right text-body text-label2">{children}</span>
    </div>
  )
}

/** A paragraph in an inset group. */
function Prose({ children }: { children: ReactNode }) {
  return <p className="whitespace-pre-line px-4 py-3 text-body">{children}</p>
}

/** Everything about one exercise, fetched with its steps. */
export function ExerciseDetail({ exercise: e, media = true }: { exercise: Exercise; media?: boolean }) {
  const { t, i18n } = useTranslation()
  const v = useVocab()
  const steps = (e.steps ?? []).filter(Boolean)
  const secondary = (e.secondary_muscles ?? []).filter(Boolean)
  const dutchText = e.source === 'hockey' && i18n.language !== 'nl'
  const englishSteps = e.source === 'library' && i18n.language === 'nl'
  const hasVideo = e.source === 'hockey' && !!youtubeId(e.video_url)
  const gear = e.equipment ?? []

  return (
    <div>
      {media &&
        (hasVideo ? (
          <VideoBlock url={e.video_url} title={e.name} poster={e.image_url} className="mb-4" />
        ) : (
          <ExerciseMedia exercise={e} className="mb-4 aspect-video w-full rounded-xl" glyphClassName="h-[62%] w-auto" />
        ))}

      <div className="mb-5 px-1">
        <h3 className="text-title2 font-bold">{e.name}</h3>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {anatomyLine(e, v) && <span className="text-subhead text-label2">{anatomyLine(e, v)}</span>}
          <SourceTag source={e.source} />
        </div>
      </div>

      <Group>
        {e.body_part && <Fact label={t('detail.bodyPart')}>{v.bodyPart(e.body_part)}</Fact>}
        {e.target && <Fact label={t('detail.target')}>{v.target(e.target)}</Fact>}
        {secondary.length > 0 && <Fact label={t('detail.secondary')}>{secondary.map((m) => v.muscle(m)).join(', ')}</Fact>}
        <Fact label={t('detail.gear')}>{gear.length ? gear.map((q) => v.gear(q)).join(', ') : t('gear.bodyweight')}</Fact>
      </Group>

      {e.hockey_benefit && (
        <Group header={t('detail.onIce')}>
          <Prose>{e.hockey_benefit}</Prose>
        </Group>
      )}

      {e.description && (
        <Group header={t('detail.about')} footer={dutchText ? t('detail.dutchNote') : undefined}>
          <Prose>{e.description}</Prose>
        </Group>
      )}

      {steps.length > 0 && (
        <Group header={t('detail.steps')} footer={englishSteps ? t('detail.englishNote') : undefined}>
          {steps.map((s, i) => (
            <div
              key={i}
              className="relative flex gap-3 px-4 py-3 after:absolute after:bottom-0 after:left-[52px] after:right-0 after:h-px after:origin-bottom after:scale-y-50 after:bg-separator last:after:hidden"
            >
              <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-fill text-footnote font-semibold text-label2">
                {i + 1}
              </span>
              <span className="text-body">{s}</span>
            </div>
          ))}
        </Group>
      )}

      {!steps.length && !e.description && !e.hockey_benefit && (
        <p className="px-4 text-footnote text-label2">{t('detail.noSteps')}</p>
      )}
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
      title={e ? t('detail.title') : error ? t('library.notFound') : ''}
      trailing={
        e?.source === 'custom' ? (
          <Button variant="plain" onClick={() => onEdit(e)}>
            {t('common.edit')}
          </Button>
        ) : undefined
      }
    >
      {loading && !e && <Spinner />}
      {error && <Empty title={t('library.notFound')}>{t('library.notFoundBody')}</Empty>}
      {e && <ExerciseDetail exercise={e} />}
      {e?.source === 'custom' && (
        <Group>
          <Row title={t('library.deleteAction')} destructive center onClick={() => remove(e)} />
        </Group>
      )}
      {e?.source === 'library' && <p className="px-4 text-footnote text-label2">{t('detail.credit')}</p>}
    </Sheet>
  )
}
