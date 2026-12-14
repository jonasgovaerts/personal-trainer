import { Line, LineChart, ResponsiveContainer, YAxis } from 'recharts'

/** Small trend line. Its own module so recharts stays out of the main chunk (Today lazy-loads it). */
export default function Sparkline({ data, color }: { data: { v: number }[]; color: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
        <YAxis hide domain={['dataMin - 2', 'dataMax + 2']} />
        <Line type="monotone" dataKey="v" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  )
}
