import { useTranslation } from 'react-i18next'
import { Backpack } from 'lucide-react'
import { Group, IconTile, Row } from '@shared/ui'
import { useOnlyBodyweight } from '../lib/data'

/** First-run nudge while the user owns nothing but bodyweight. */
export function GearHint() {
  const { t } = useTranslation()
  if (!useOnlyBodyweight()) return null
  return (
    <Group>
      <Row
        to="/gear"
        icon={
          <IconTile tone="gray" size={36}>
            <Backpack />
          </IconTile>
        }
        title={t('gearHint.title')}
        subtitle={t('gearHint.body')}
      />
    </Group>
  )
}
