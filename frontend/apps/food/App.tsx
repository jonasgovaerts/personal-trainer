import { Navigate, Route, Routes } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BookMarked, CalendarDays, UtensilsCrossed } from 'lucide-react'
import { AppShell } from '@shared/AppShell'
import Meals from './pages/Meals'
import Month from './pages/Month'
import Today from './pages/Today'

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
