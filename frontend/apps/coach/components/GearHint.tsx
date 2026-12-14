import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useOnlyBodyweight } from '../lib/data'

/** First-run nudge while the user owns nothing but bodyweight. */
export function GearHint() {
  const { t } = useTranslation()
  if (!useOnlyBodyweight()) return null
  return (
    <div className="mb-6 flex flex-col gap-3 border border-blueline/40 border-l-[3px] border-l-blueline bg-board p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-display text-lg font-semibold uppercase">{t('gearHint.title')}</p>
        <p className="text-sm text-muted">{t('gearHint.body')}</p>
      </div>
      <Link
        to="/gear"
        className="inline-flex h-10 shrink-0 items-center gap-2 self-start border border-ink/80 px-4 font-display text-[15px] font-semibold uppercase tracking-board hover:bg-ink hover:text-ice sm:self-auto"
      >
        {t('gearHint.action')}
        <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </div>
  )
}
