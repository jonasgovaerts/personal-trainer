import { useEffect, useState } from 'react'

// Recharts needs real colour strings, not CSS variables, so read the current
// theme tokens and re-read them when the theme class on <html> changes.
const TOKENS = ['ink', 'muted', 'line', 'goal', 'blueline', 'good', 'board', 'ice'] as const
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

/** Shared axis/tooltip props for a flat, rule-line chart look. */
export function chartChrome(c: ChartColors) {
  return {
    grid: { stroke: c.line, vertical: false },
    axis: { stroke: c.muted, fontSize: 12, tickLine: false, axisLine: { stroke: c.line } },
    tooltip: {
      contentStyle: {
        background: c.board,
        border: `1px solid ${c.line}`,
        borderRadius: 2,
        fontFamily: 'Barlow, system-ui, sans-serif',
        fontSize: 13,
      },
      labelStyle: { color: c.muted },
      itemStyle: { color: c.ink },
      cursor: { stroke: c.line },
    },
  }
}
