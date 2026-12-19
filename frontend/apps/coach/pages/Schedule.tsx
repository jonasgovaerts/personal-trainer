// The Schedule page: upcoming events with AI plans, then the training-plan week view, Mon to Sun.
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@shared/ui'
import { EventsSection } from '../components/EventPlan'
import { WeekView } from '../components/WeekView'

export default function Schedule() {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader title={t('nav.schedule')} />
      <EventsSection />
      <WeekView />
    </>
  )
}
