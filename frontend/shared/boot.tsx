import React, { type ReactNode } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles.css'
import { BootScreen } from './AppShell'
import { initI18n, type Resources } from './i18n'
import { followSystemAppearance } from './prefs'
import { SessionProvider } from './session'
import { UIProvider } from './ui/feedback'

const RELOAD_KEY = 'pt-chunk-reload-at'

/**
 * A lazy chunk can disappear when a new build is deployed while a tab is open.
 * Reload once to fetch the new index.html; the 30 s guard stops a reload loop.
 */
function reloadOnStaleChunk() {
  window.addEventListener('vite:preloadError', (event) => {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0)
    if (Date.now() - last < 30_000) return
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
    event.preventDefault()
    window.location.reload()
  })
}

/** Mounts an app: appearance, i18n, router, session (meta + profile), toasts. */
export function boot(resources: Resources, app: ReactNode) {
  reloadOnStaleChunk()
  followSystemAppearance()
  initI18n(resources)
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <BrowserRouter>
        <SessionProvider loading={<BootScreen />} failed={<BootScreen failed />}>
          <UIProvider>{app}</UIProvider>
        </SessionProvider>
      </BrowserRouter>
    </React.StrictMode>,
  )
}
