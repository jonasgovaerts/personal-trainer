import { lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BookMarked, CalendarDays, UtensilsCrossed } from 'lucide-react'
import { AppShell } from '@shared/AppShell'
import Today from './pages/Today'

// Only the start page is in the main chunk; the others load on first visit.
const Meals = lazy(() => import('./pages/Meals'))
const Month = lazy(() => import('./pages/Month'))

export default function App() {
  const { t } = useTranslation()
  return (
    <AppShell
      app="food"
      nav={[
        { to: '/', label: t('nav.today'), icon: <UtensilsCrossed />, end: true },
        { to: '/month', label: t('nav.month'), icon: <CalendarDays /> },
        { to: '/meals', label: t('nav.meals'), icon: <BookMarked /> },
      ]}
    >
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/month" element={<Month />} />
        <Route path="/meals" element={<Meals />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  )
}
