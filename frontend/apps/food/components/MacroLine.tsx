import { useTranslation } from 'react-i18next'
import { cn } from '@shared/cn'
import { fmtNum } from '@shared/format'

/**
 * Compact macro readout for a row subtitle: "250 g  P 30  C 12  F 8".
 * Secondary text; the letters sit one step lighter than the numbers.
 */
export function MacroLine({
  protein,
  carbs,
  fat,
  fiber,
  amount,
  as: Tag = 'span',
  className,
}: {
  protein: number
  carbs: number
  fat: number
  /** Shown only when > 0. */
  fiber?: number
  /** Leading portion, e.g. "250 g". */
  amount?: string
  as?: 'span' | 'p' | 'div'
  className?: string
}) {
  const { t } = useTranslation()
  const parts: [string, string][] = [
    [t('food.short.p'), fmtNum(protein, 1)],
    [t('food.short.c'), fmtNum(carbs, 1)],
    [t('food.short.f'), fmtNum(fat, 1)],
  ]
  if (fiber && fiber > 0) parts.push([t('food.short.fi'), fmtNum(fiber, 1)])
  return (
    <Tag className={cn('num flex flex-wrap gap-x-2.5 text-label2', className)}>
      {amount && <span className="whitespace-nowrap">{amount}</span>}
      {parts.map(([label, value]) => (
        <span key={label} className="whitespace-nowrap">
          <span className="text-label3">{label}</span> {value}
        </span>
      ))}
    </Tag>
  )
}
