import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Play } from 'lucide-react'
import { cn } from '@shared/cn'
import { embedUrl, youtubeId } from '../lib/youtube'

/**
 * A YouTube demo that only embeds the player once it is tapped. Before that it
 * shows the stored poster image (when there is one). Renders nothing when the
 * stored URL doesn't hold a valid video id.
 */
export function VideoBlock({
  url,
  title,
  poster,
  className,
}: {
  url: string | undefined
  title: string
  poster?: string
  className?: string
}) {
  const { t } = useTranslation()
  const [playing, setPlaying] = useState(false)
  const [broken, setBroken] = useState(false)
  const id = youtubeId(url)
  if (!id) return null
  const img = poster && /^https:\/\//.test(poster) && !broken ? poster : null

  return (
    <div className={cn('relative aspect-video w-full overflow-hidden rounded-xl bg-black', className)}>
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
          aria-label={t('video.watch')}
          className="group absolute inset-0 flex items-center justify-center text-white"
        >
          {img && (
            <img
              src={img}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setBroken(true)}
              className="absolute inset-0 h-full w-full object-cover opacity-90 transition-opacity group-hover:opacity-100"
            />
          )}
          <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-black/45 backdrop-blur-md transition-transform group-hover:scale-105 group-active:scale-95">
            <Play className="ml-1 h-7 w-7 fill-current" aria-hidden />
          </span>
          <span className="absolute bottom-2.5 left-3 rounded-full bg-black/45 px-2.5 py-1 text-caption1 font-semibold backdrop-blur-md">
            {t('video.source')}
          </span>
        </button>
      )}
    </div>
  )
}
