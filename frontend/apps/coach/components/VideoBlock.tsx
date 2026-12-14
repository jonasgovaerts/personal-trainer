import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Play } from 'lucide-react'
import { cn } from '@shared/cn'
import { embedUrl, youtubeId } from '../lib/youtube'

/**
 * A YouTube demo that loads nothing from YouTube until it is tapped. Renders
 * nothing when the stored URL doesn't hold a valid video id.
 */
export function VideoBlock({ url, title, className }: { url: string | undefined; title: string; className?: string }) {
  const { t } = useTranslation()
  const [playing, setPlaying] = useState(false)
  const id = youtubeId(url)
  if (!id) return null

  return (
    <div className={cn('relative aspect-video w-full overflow-hidden border border-line bg-sb', className)}>
      {playing ? (
        <iframe
          src={embedUrl(id)}
          title={title}
          className="absolute inset-0 h-full w-full border-0"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          allowFullScreen
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          className="group absolute inset-0 flex flex-col items-start justify-end gap-1 p-4 text-left text-sb-ink"
        >
          {/* Rink markings: centre line and faceoff circle. */}
          <span className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 bg-goal/70" aria-hidden />
          <span
            className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-blueline/70"
            aria-hidden
          />
          <span className="relative flex h-12 w-12 items-center justify-center border-2 border-sb-ink bg-sb transition-colors group-hover:bg-goal group-hover:border-goal">
            <Play className="h-5 w-5 fill-current" aria-hidden />
          </span>
          <span className="relative font-display text-xl font-bold uppercase tracking-board">{t('video.watch')}</span>
          <span className="relative text-xs text-sb-dim">{t('video.source')}</span>
        </button>
      )}
    </div>
  )
}
