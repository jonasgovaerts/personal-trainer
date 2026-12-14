import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@shared/cn'
import { appUrl } from '@shared/api'
import { fmtNum } from '@shared/format'
import { buttonClasses, Card, Rings, tone, type Tone } from '@shared/ui'
import { FIBER_GOAL } from '../lib/calc'
import type { Goals } from '../lib/goals'
import type { Macros } from '../lib/types'

function useWide(query = '(min-width: 640px)') {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return wide
}

/**
 * The day at a glance, Fitness style: concentric rings for calories, protein,
 * carbs and fat, with a legend beside them. When coach/core report activity,
 * the calorie ring is net of it.
 */
export function DayBoard({ eaten, burned, goals }: { eaten: Macros; burned: number | null; goals: Goals }) {
  const { t } = useTranslation()
  const wide = useWide()
  const active = burned && burned > 0 ? burned : 0
  const net = Math.max(0, eaten.calories - active)
  const left = goals.calories - net
  const over = left < 0

  const rings: { tone: Tone; label: string; value: number; goal: number; unit: string }[] = [
    { tone: 'move', label: active ? t('food.board.net') : t('macro.calories'), value: net, goal: goals.calories, unit: t('unit.kcal') },
    { tone: 'exercise', label: t('macro.protein'), value: eaten.protein, goal: goals.protein, unit: t('unit.g') },
    { tone: 'stand', label: t('macro.carbs'), value: eaten.carbs, goal: goals.carbs, unit: t('unit.g') },
    { tone: 'indigo', label: t('macro.fat'), value: eaten.fat, goal: goals.fat, unit: t('unit.g') },
  ]

  return (
    <Card
      title={t('food.board.title')}
      tone="move"
      action={
        <a href={appUrl('core', '/settings')} className={buttonClasses('plain', 'sm', '-mr-2')}>
          {t('food.board.changeGoals')}
        </a>
      }
    >
      <div className="flex items-center gap-5 sm:gap-7">
        <Rings
          size={wide ? 176 : 132}
          rings={rings.map((r) => ({ tone: r.tone, value: r.value, goal: r.goal }))}
          label={rings.map((r) => `${r.label} ${fmtNum(r.value)} / ${fmtNum(r.goal)} ${r.unit}`).join(', ')}
        />
        <ul className="min-w-0 flex-1 space-y-2.5 sm:space-y-3">
          {rings.map((r) => (
            <li key={r.tone} className="min-w-0">
              <p className={cn('truncate text-subhead font-semibold', tone.text[r.tone])}>
                {r.label}
              </p>
              <p className="num truncate leading-tight">
                <span className="text-title3 font-semibold">{fmtNum(r.value)}</span>
                <span className="text-subhead text-label2">
                  {' / '}
                  {fmtNum(r.goal)} {r.unit}
                </span>
              </p>
            </li>
          ))}
        </ul>
      </div>

      <dl className="hairline-t mt-4 grid grid-cols-3 gap-3 pt-3">
        <Figure label={over ? t('food.board.over') : t('food.board.left')} className={over ? 'text-red' : undefined}>
          {fmtNum(Math.abs(left))}
          <Unit>{t('unit.kcal')}</Unit>
        </Figure>
        {active > 0 ? (
          <Figure label={t('food.board.active')} className="text-orange">
            {fmtNum(active)}
            <Unit>{t('unit.kcal')}</Unit>
          </Figure>
        ) : (
          <Figure label={t('food.board.eaten')}>
            {fmtNum(eaten.calories)}
            <Unit>{t('unit.kcal')}</Unit>
          </Figure>
        )}
        <Figure label={t('food.macro.fiber')}>
          {fmtNum(eaten.fiber)}
          <Unit>/ {fmtNum(FIBER_GOAL)} {t('unit.g')}</Unit>
        </Figure>
      </dl>
    </Card>
  )
}

function Figure({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-footnote text-label2">{label}</dt>
      <dd className={cn('num truncate text-headline', className)}>{children}</dd>
    </div>
  )
}

function Unit({ children }: { children: ReactNode }) {
  return <span className="ml-1 text-footnote font-normal text-label2">{children}</span>
}
