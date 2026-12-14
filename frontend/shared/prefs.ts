// Language lives in a cookie on the parent domain, so switching to Dutch in one
// app carries over to the other two. Appearance follows the system setting.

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
  const parts = [`${name}=${encodeURIComponent(value)}`, 'path=/', 'max-age=31536000', 'SameSite=Lax']
  if (domain) parts.push(`domain=${domain}`)
  if (window.location.protocol === 'https:') parts.push('Secure')
  document.cookie = parts.join('; ')
}

/**
 * Mirror the system appearance onto `.dark` and keep it in sync. Charts read
 * the class to pick colours, so a class beats a bare media query here.
 */
export function followSystemAppearance() {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
  const apply = () => {
    const dark = !!mq?.matches
    document.documentElement.classList.toggle('dark', dark)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#F2F2F7')
  }
  apply()
  mq?.addEventListener?.('change', apply)
}

export function getLang(): Lang {
  const saved = readCookie('pt_lang')
  if (saved === 'en' || saved === 'nl') return saved
  return navigator.language?.toLowerCase().startsWith('nl') ? 'nl' : 'en'
}

export function setLang(lang: Lang) {
  writeCookie('pt_lang', lang)
}
