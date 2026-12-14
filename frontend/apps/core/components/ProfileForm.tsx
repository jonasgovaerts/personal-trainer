import { useTranslation } from 'react-i18next'
import { cn } from '@shared/cn'
import { Field, Input, Segmented, Select } from '@shared/ui'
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

/** Profile fields, grouped so the setup wizard can show one group per step. */
export function ProfileForm({
  value,
  onChange,
  sections = ['who', 'body', 'activity'],
}: {
  value: ProfileDraft
  onChange: (d: ProfileDraft) => void
  sections?: Section[]
}) {
  const { t } = useTranslation()
  const set = (k: keyof ProfileDraft) => (v: string) => onChange({ ...value, [k]: v })

  return (
    <div className="space-y-6">
      {sections.includes('who') && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('profile.name')} className="sm:col-span-2">
            {(id) => (
              <Input id={id} value={value.name} onChange={(e) => set('name')(e.target.value)} autoComplete="given-name" />
            )}
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-muted">{t('profile.gender')}</span>
            <Segmented
              value={value.gender === 'female' ? 'female' : 'male'}
              onChange={set('gender')}
              options={[
                { value: 'male', label: t('profile.gender.male') },
                { value: 'female', label: t('profile.gender.female') },
              ]}
              className="self-start"
            />
          </div>
          <Field label={t('profile.birthDate')}>
            {(id) => (
              <Input id={id} type="date" value={value.birth_date} onChange={(e) => set('birth_date')(e.target.value)} />
            )}
          </Field>
          <Field label={t('profile.position')} className="sm:col-span-2">
            {(id) => (
              <Select id={id} value={value.hockey_position} onChange={(e) => set('hockey_position')(e.target.value)}>
                {POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {t(`position.${p}`)}
                  </option>
                ))}
                {!POSITIONS.includes(value.hockey_position as (typeof POSITIONS)[number]) && (
                  <option value={value.hockey_position}>{value.hockey_position}</option>
                )}
              </Select>
            )}
          </Field>
        </div>
      )}

      {sections.includes('body') && (
        <div className="grid grid-cols-3 gap-3">
          <Field label={t('profile.height')} unit="cm">
            {(id) => (
              <Input id={id} type="number" inputMode="decimal" value={value.height} onChange={(e) => set('height')(e.target.value)} className="num text-lg" />
            )}
          </Field>
          <Field label={t('profile.weight')} unit="kg">
            {(id) => (
              <Input
                id={id}
                type="number"
                inputMode="decimal"
                step="0.1"
                value={value.current_weight}
                onChange={(e) => set('current_weight')(e.target.value)}
                className="num text-lg"
              />
            )}
          </Field>
          <Field label={t('profile.target')} unit="kg">
            {(id) => (
              <Input
                id={id}
                type="number"
                inputMode="decimal"
                step="0.1"
                value={value.target_weight}
                onChange={(e) => set('target_weight')(e.target.value)}
                className="num text-lg"
              />
            )}
          </Field>
        </div>
      )}

      {sections.includes('activity') && (
        <fieldset>
          <legend className="mb-2 text-[13px] font-medium text-muted">{t('profile.activity')}</legend>
          <div className="divide-y divide-line border border-line bg-board">
            {ACTIVITY_LEVELS.map((lvl) => {
              const active = value.activity_level === lvl
              return (
                <label
                  key={lvl}
                  className={cn(
                    'relative flex cursor-pointer items-center gap-4 px-4 py-3 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-blueline',
                    active ? 'bg-ink text-ice' : 'hover:bg-ice',
                  )}
                >
                  <input
                    type="radio"
                    name="activity"
                    value={lvl}
                    checked={active}
                    onChange={() => set('activity_level')(lvl)}
                    className="sr-only"
                  />
                  <span className="num w-12 text-xl font-bold">×{lvl}</span>
                  <span className="min-w-0">
                    <span className="block font-medium">{t(`activity.${lvl}`)}</span>
                    <span className={cn('block text-sm', active ? 'text-ice/70' : 'text-muted')}>
                      {t(`activity.${lvl}.desc`)}
                    </span>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
      )}
    </div>
  )
}
