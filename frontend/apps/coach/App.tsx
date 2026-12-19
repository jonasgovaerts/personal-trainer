import { lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Backpack, BookOpen, CalendarDays, ClipboardList, History as HistoryIcon, ListOrdered } from 'lucide-react'
import { AppShell } from '@shared/AppShell'
import Plans from './pages/Plans'

// Only the start page is in the main chunk; the others load on first visit.
const Builder = lazy(() => import('./pages/Builder'))
const Gear = lazy(() => import('./pages/Gear'))
const History = lazy(() => import('./pages/History'))
const Library = lazy(() => import('./pages/Library'))
const Schedule = lazy(() => import('./pages/Schedule'))
const Session = lazy(() => import('./pages/Session'))

export default function App() {
  const { t } = useTranslation()
  return (
    <AppShell
      app="coach"
      nav={[
        { to: '/', label: t('nav.schedule'), icon: <CalendarDays />, end: true },
        { to: '/plans', label: t('nav.plans'), icon: <ClipboardList /> },
        { to: '/library', label: t('nav.library'), icon: <BookOpen /> },
        { to: '/builder', label: t('nav.builder'), icon: <ListOrdered /> },
        { to: '/history', label: t('nav.history'), icon: <HistoryIcon /> },
        { to: '/gear', label: t('nav.gear'), icon: <Backpack /> },
      ]}
    >
      <Routes>
        <Route path="/" element={<Schedule />} />
        <Route path="/plans" element={<Plans />} />
        <Route path="/schedule" element={<Navigate to="/" replace />} />
        <Route path="/library" element={<Library />} />
        <Route path="/library/:id" element={<Library />} />
        <Route path="/builder" element={<Builder />} />
        <Route path="/builder/:id" element={<Builder />} />
        <Route path="/session" element={<Session />} />
        <Route path="/history" element={<History />} />
        <Route path="/gear" element={<Gear />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  )
}
