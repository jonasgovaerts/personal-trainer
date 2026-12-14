import { useTranslation } from 'react-i18next'
import { appUrl } from '@shared/api'
import { cn } from '@shared/cn'
import { fmtNum } from '@shared/format'
import { Meter } from '@shared/ui'
import { FIBER_GOAL } from '../lib/calc'
import type { Goals } from '../lib/goals'
import type { Macros } from '../lib/types'

/**
 * The day's score: calories as a big board number against the goal, then the
 * macros as meters. When coach/core report activity, the number is net of it.
 */
export function DayBoard({ eaten, burned, goals }: { eaten: Macros; burned: number | null; goals: Goals }) {
  const { t } = useTranslation()
  const active = burned && burned > 0 ? burned : 0
  const net = Math.max(0, eaten.calories - active)
  const left = goals.calories - net
  const over = left < 0

  return (
    <section aria-label={t('food.board.label')} className="border border-line bg-board">
      <div className="grid lg:grid-cols-[1.15fr_1fr]">
        <div className="border-b border-line p-4 sm:p-6 lg:border-b-0 lg:border-r">
          <p className="board-label text-muted">{active ? t('food.board.net') : t('food.board.eaten')}</p>
          <div className="mt-1 flex flex-wrap items-end gap-x-3 gap-y-1">
            <span className={cn('num text-[72px] font-bold leading-[0.82] sm:text-[96px]', over ? 'text-goal' : 'text-ink')}>
              {fmtNum(net)}
            </span>
            <span className="num pb-1 text-2xl font-semibold text-muted">
              / {fmtNum(goals.calories)} <span className="text-base">{t('unit.kcal')}</span>
            </span>
          </div>
          <Meter value={net} goal={goals.calories} className="mt-4" />
          <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
            <div>
              <dt className="text-[13px] font-medium text-muted">{over ? t('food.board.over') : t('food.board.left')}</dt>
              <dd className={cn('num text-[28px] font-bold leading-none', over ? 'text-goal' : 'text-good')}>
                {fmtNum(Math.abs(left))}
              </dd>
            </div>
            {active > 0 && (
              <>
                <div>
                  <dt className="text-[13px] font-medium text-muted">{t('food.board.food')}</dt>
                  <dd className="num text-[28px] font-bold leading-none">{fmtNum(eaten.calories)}</dd>
                </div>
                <div>
                  <dt className="text-[13px] font-medium text-muted">{t('food.board.active')}</dt>
                  <dd className="num text-[28px] font-bold leading-none text-blueline">−{fmtNum(active)}</dd>
                </div>
              </>
            )}
          </dl>
        </div>

        <div className="flex flex-col justify-between gap-4 p-4 sm:p-6">
          <div className="space-y-4">
            <Meter label={t('macro.protein')} value={eaten.protein} goal={goals.protein} unit="g" tone="blueline" />
            <Meter label={t('macro.carbs')} value={eaten.carbs} goal={goals.carbs} unit="g" />
            <Meter label={t('macro.fat')} value={eaten.fat} goal={goals.fat} unit="g" />
            <Meter label={t('food.macro.fiber')} value={eaten.fiber} goal={FIBER_GOAL} unit="g" tone="good" />
          </div>
          <a href={appUrl('core', '/settings')} className="self-start text-sm font-medium text-blueline hover:underline">
            {t('food.board.changeGoals')}
          </a>
        </div>
      </div>
    </section>
  )
}
