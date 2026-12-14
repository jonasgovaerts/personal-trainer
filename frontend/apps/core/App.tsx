import { lazy, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Heart, LineChart, MessageCircle, PersonStanding, Settings as SettingsIcon } from 'lucide-react'
import { AppShell } from '@shared/AppShell'
import { useSession } from '@shared/session'
import { SetupWizard } from './components/SetupWizard'
import { profileComplete } from './lib/goals'
import Today from './pages/Today'

// Only the start page is in the main chunk; the others load on first visit.
const Ask = lazy(() => import('./pages/Ask'))
const Body = lazy(() => import('./pages/Body'))
const Progress = lazy(() => import('./pages/Progress'))
const Settings = lazy(() => import('./pages/Settings'))

export default function App() {
  const { t } = useTranslation()
  const { profile } = useSession()
  const [forceSetup, setForceSetup] = useState(false)
  const needsSetup = forceSetup || !profileComplete(profile)

  return (
    <>
      <AppShell
        app="core"
        nav={[
          { to: '/', label: t('nav.today'), icon: <Heart />, end: true },
          { to: '/body', label: t('nav.body'), icon: <PersonStanding /> },
          { to: '/progress', label: t('nav.progress'), icon: <LineChart /> },
          { to: '/ask', label: t('nav.ask'), icon: <MessageCircle /> },
          { to: '/settings', label: t('nav.settings'), icon: <SettingsIcon /> },
        ]}
      >
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/body" element={<Body />} />
          <Route path="/progress" element={<Progress />} />
          <Route path="/ask" element={<Ask />} />
          <Route path="/settings" element={<Settings onRerunSetup={() => setForceSetup(true)} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
      {needsSetup && (
        <SetupWizard onDone={() => setForceSetup(false)} onCancel={forceSetup && profileComplete(profile) ? () => setForceSetup(false) : undefined} />
      )}
    </>
  )
}
