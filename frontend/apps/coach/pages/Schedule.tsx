// The Schedule page: the training-plan week view, Mon to Sun.
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@shared/ui'
import { WeekView } from '../components/WeekView'

export default function Schedule() {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader title={t('nav.schedule')} />
      <WeekView />
    </>
  )
}
