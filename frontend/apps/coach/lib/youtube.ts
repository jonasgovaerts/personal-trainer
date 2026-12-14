// YouTube embeds are built only from a validated 11-character video id, never
// from the stored URL itself, and always on the privacy-enhanced domain.

const ID = /^[A-Za-z0-9_-]{11}$/

export function youtubeId(url: string | undefined | null): string | null {
  if (!url) return null
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  const host = u.hostname.replace(/^www\.|^m\./, '')
  let id: string | null = null
  if (host === 'youtu.be') {
    id = u.pathname.split('/')[1] ?? null
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v')
    else {
      const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/]+)/)
      id = m ? m[1] : null
    }
  }
  return id && ID.test(id) ? id : null
}

export function embedUrl(id: string, autoplay = true): string {
  if (!ID.test(id)) throw new Error('invalid video id')
  const q = new URLSearchParams({ rel: '0', modestbranding: '1', playsinline: '1' })
  if (autoplay) q.set('autoplay', '1')
  return `https://www.youtube-nocookie.com/embed/${id}?${q.toString()}`
}
