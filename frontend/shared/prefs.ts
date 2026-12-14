// Language and theme live in cookies on the parent domain, so switching to Dutch
// or night mode in one app carries over to the other two.

export type Theme = 'light' | 'dark'
export type Lang = 'en' | 'nl'

/** food.jonasg.be -> .jonasg.be ; localhost/IPs -> host-only. */
function parentDomain(): string | undefined {
  const host = window.location.hostname
  if (host === 'localhost' || /^[\d.]+$/.test(host) || host.includes(':')) return undefined
  const parts = host.split('.')
  if (parts.length < 3) return undefined
  return '.' + parts.slice(1).join('.')
}

export function readCookie(name: string): string | undefined {
  const match = document.cookie.split('; ').find((c) => c.startsWith(name + '='))
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined
}

export function writeCookie(name: string, value: string) {
  const domain = parentDomain()
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'path=/',
    'max-age=31536000',
    'SameSite=Lax',
  ]
  if (domain) parts.push(`domain=${domain}`)
  if (window.location.protocol === 'https:') parts.push('Secure')
  document.cookie = parts.join('; ')
}

export function getTheme(): Theme {
  const saved = readCookie('pt_theme')
  if (saved === 'light' || saved === 'dark') return saved
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  const meta = document.querySelector('meta[name="theme-color"]')
  // The scoreboard strip colour, so the mobile status bar blends into it.
  meta?.setAttribute('content', theme === 'dark' ? '#050B12' : '#0B1B2B')
}

export function setTheme(theme: Theme) {
  writeCookie('pt_theme', theme)
  applyTheme(theme)
}

export function getLang(): Lang {
  const saved = readCookie('pt_lang')
  if (saved === 'en' || saved === 'nl') return saved
  return navigator.language?.toLowerCase().startsWith('nl') ? 'nl' : 'en'
}

export function setLang(lang: Lang) {
  writeCookie('pt_lang', lang)
}
