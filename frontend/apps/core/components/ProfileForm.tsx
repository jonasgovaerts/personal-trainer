import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronsUpDown } from 'lucide-react'
import { FieldRow, Group, Segmented } from '@shared/ui'
import { CheckRow } from './bits'
import { ACTIVITY_LEVELS, POSITIONS } from '../lib/goals'

export interface ProfileDraft {
  name: string
  gender: string
  birth_date: string
  height: string
  current_weight: string
  target_weight: string
  activity_level: string
  hockey_position: string
}

export function draftFrom(p: {
  name: string
  gender: string
  birth_date: string
  height: number
  current_weight: number
  target_weight: number
  activity_level: string
  hockey_position: string
}): ProfileDraft {
  return {
    name: p.name || '',
    gender: p.gender || 'male',
    birth_date: p.birth_date || '',
    height: p.height ? String(p.height) : '',
    current_weight: p.current_weight ? String(p.current_weight) : '',
    target_weight: p.target_weight ? String(p.target_weight) : '',
    activity_level: p.activity_level || '1.375',
    hockey_position: p.hockey_position || 'Aanvaller',
  }
}

export function bodyFrom(d: ProfileDraft) {
  const current = parseFloat(d.current_weight) || 0
  return {
    name: d.name.trim(),
    gender: d.gender,
    birth_date: d.birth_date,
    height: parseFloat(d.height) || 0,
    current_weight: current,
    target_weight: parseFloat(d.target_weight) || current,
    activity_level: d.activity_level,
    hockey_position: d.hockey_position,
  }
}

type Section = 'who' | 'body' | 'activity'

/** Native select styled as a trailing value with the iOS up/down chevrons. */
export function ValueSelect({
  id,
  className,
  value,
  onChange,
  children,
}: {
  id: string
  className: string
  value: string
  onChange: (v: string) => void
  children: ReactNode
}) {
  return (
    <span className="relative flex min-w-0 flex-1 items-center justify-end">
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${className} cursor-pointer pr-5`}
        style={{ textAlignLast: 'right' }}
      >
        {children}
      </select>
      <ChevronsUpDown className="pointer-events-none absolute right-0 h-3.5 w-3.5 text-label3" aria-hidden />
    </span>
  )
}

/**
 * Profile fields as inset grouped lists, one Group per section so the setup
 * wizard can show one per step. `headers` adds the section titles (Settings).
 */
export function ProfileForm({
  value,
  onChange,
  sections = ['who', 'body', 'activity'],
  headers,
  footers,
}: {
  value: ProfileDraft
  onChange: (d: ProfileDraft) => void
  sections?: Section[]
  headers?: boolean
  footers?: Partial<Record<Section, ReactNode>>
}) {
  const { t } = useTranslation()
  const set = (k: keyof ProfileDraft) => (v: string) => onChange({ ...value, [k]: v })

  const number = (k: 'height' | 'current_weight' | 'target_weight', step?: string) => (id: string, cls: string) => (
    <input
      id={id}
      type="number"
      inputMode="decimal"
      step={step}
      placeholder="0"
      value={value[k]}
      onChange={(e) => set(k)(e.target.value)}
      className={`${cls} num`}
    />
  )

  return (
    <>
      {sections.includes('who') && (
        <Group header={headers ? t('profile.section.who') : undefined} footer={footers?.who}>
          <FieldRow label={t('profile.name')}>
            {(id, cls) => (
              <input
                id={id}
                value={value.name}
                onChange={(e) => set('name')(e.target.value)}
                autoComplete="given-name"
                placeholder={t('profile.namePlaceholder')}
                className={cls}
              />
            )}
          </FieldRow>
          <FieldRow label={t('profile.gender')}>
            {() => (
              <Segmented
                size="sm"
                label={t('profile.gender')}
                value={value.gender === 'female' ? 'female' : 'male'}
                onChange={set('gender')}
                options={[
                  { value: 'male', label: t('profile.gender.male') },
                  { value: 'female', label: t('profile.gender.female') },
                ]}
              />
            )}
          </FieldRow>
          <FieldRow label={t('profile.birthDate')}>
            {(id, cls) => (
              <input
                id={id}
                type="date"
                value={value.birth_date}
                onChange={(e) => set('birth_date')(e.target.value)}
                className={`${cls} [&::-webkit-date-and-time-value]:text-right`}
              />
            )}
          </FieldRow>
          <FieldRow label={t('profile.position')}>
            {(id, cls) => (
              <ValueSelect id={id} className={cls} value={value.hockey_position} onChange={set('hockey_position')}>
                {POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {t(`position.${p}`)}
                  </option>
                ))}
                {!POSITIONS.includes(value.hockey_position as (typeof POSITIONS)[number]) && (
                  <option value={value.hockey_position}>{value.hockey_position}</option>
                )}
              </ValueSelect>
            )}
          </FieldRow>
        </Group>
      )}

      {sections.includes('body') && (
        <Group header={headers ? t('profile.section.body') : undefined} footer={footers?.body}>
          <FieldRow label={t('profile.height')} unit="cm">
            {number('height')}
          </FieldRow>
          <FieldRow label={t('profile.weight')} unit="kg">
            {number('current_weight', '0.1')}
          </FieldRow>
          <FieldRow label={t('profile.target')} unit="kg">
            {number('target_weight', '0.1')}
          </FieldRow>
        </Group>
      )}

      {sections.includes('activity') && (
        <Group header={headers ? t('profile.activity') : undefined} footer={footers?.activity}>
          <div role="radiogroup" aria-label={t('profile.activity')}>
            {ACTIVITY_LEVELS.map((lvl) => (
              <CheckRow
                key={lvl}
                title={t(`activity.${lvl}`)}
                subtitle={t(`activity.${lvl}.desc`)}
                checked={value.activity_level === lvl}
                onSelect={() => set('activity_level')(lvl)}
              />
            ))}
          </div>
        </Group>
      )}
    </>
  )
}
