import React, { type ReactNode } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles.css'
import { BootScreen } from './AppShell'
import { initI18n, type Resources } from './i18n'
import { applyTheme, getTheme } from './prefs'
import { SessionProvider } from './session'
import { UIProvider } from './ui/feedback'

/** Mounts an app: theme, i18n, router, session (meta + profile), toasts. */
export function boot(resources: Resources, app: ReactNode) {
  applyTheme(getTheme())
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
