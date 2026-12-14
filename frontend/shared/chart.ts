import { useEffect, useState } from 'react'

// Recharts needs real colour strings, not CSS variables, so read the current
// tokens and re-read them when the appearance class on <html> changes.
const TOKENS = [
  'label',
  'label2',
  'label3',
  'separator',
  'card',
  'canvas',
  'tint',
  'red',
  'orange',
  'green',
  'teal',
  'indigo',
  'pink',
  'purple',
  'move',
  'exercise',
  'stand',
] as const
export type ChartColors = Record<(typeof TOKENS)[number], string>

function read(): ChartColors {
  const style = getComputedStyle(document.documentElement)
  const out = {} as ChartColors
  for (const t of TOKENS) out[t] = `rgb(${style.getPropertyValue(`--${t}`).trim().split(/\s+/).join(',')})`
  return out
}

export function useChartColors(): ChartColors {
  const [colors, setColors] = useState<ChartColors>(read)
  useEffect(() => {
    const obs = new MutationObserver(() => setColors(read()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  return colors
}

const FONT = '-apple-system, BlinkMacSystemFont, system-ui, sans-serif'

/**
 * Axis/tooltip props in the Health app style: no axis lines, light horizontal
 * grid, small secondary-label ticks, a rounded floating tooltip.
 */
export function chartChrome(c: ChartColors) {
  return {
    grid: { stroke: c.separator, strokeDasharray: '2 3', vertical: false },
    axis: {
      stroke: c.label2,
      fontSize: 11,
      fontFamily: FONT,
      tickLine: false,
      axisLine: false,
    },
    tooltip: {
      contentStyle: {
        background: c.card,
        border: 'none',
        borderRadius: 12,
        boxShadow: '0 8px 32px rgb(0 0 0 / 0.14)',
        fontFamily: FONT,
        fontSize: 13,
        padding: '8px 12px',
      },
      labelStyle: { color: c.label2, marginBottom: 2 },
      itemStyle: { color: c.label, padding: 0 },
      cursor: { stroke: c.separator, strokeWidth: 1 },
    },
  }
}
