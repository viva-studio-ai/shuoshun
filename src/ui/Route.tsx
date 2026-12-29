// 练习台上面那条路：七站，每说完一句，线就接到下一站。
import icons from './icons.json'
import { useNarrow } from './hooks.ts'

const IC = icons as Record<string, string>

export function Route({ stops, at, done }: { stops: string[]; at: number; done: (number | null)[] }) {
  const narrow = useNarrow()
  const W = 980, H = narrow ? 190 : 118, n = stops.length, r = narrow ? 48 : 31
  const x = (i: number) => (narrow ? 62 : 48) + (i * (W - (narrow ? 124 : 96))) / (n - 1)
  const y = (i: number) => H / 2 + (i % 2 ? 1 : -1) * (narrow ? 22 : 14)
  const link = (i: number) => { const a = x(i), b = x(i + 1), m = (a + b) / 2; return `M${a} ${y(i)}C${m} ${y(i)} ${m} ${y(i + 1)} ${b} ${y(i + 1)}` }
  return (
    <svg className="route" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`第 ${at + 1} 句，共 ${n} 句`}>
      {stops.slice(1).map((_, i) => <path key={i} d={link(i)} fill="none" stroke={i < at ? '#d8f36a' : '#1d614c'} strokeWidth={narrow ? 13 : 8} strokeLinecap="round" />)}
      {stops.map((s, i) => {
        const on = i === at, past = i < at, k = (r * (on ? 1.32 : 1) * 1.16) / 128
        return (
          <g key={i} transform={`translate(${x(i)} ${y(i)})`}>
            <circle r={r * (on ? 1.32 : 1)} fill={on ? '#d8f36a' : past ? '#1b9a68' : '#1d614c'} />
            <g transform={`scale(${k / 1.32}) translate(-128 -128)`} fill={on ? '#0c3a2c' : past ? '#fff' : '#8fb5a3'} dangerouslySetInnerHTML={{ __html: IC[s] ?? '' }} />
            {done[i] !== null && done[i] !== undefined && !on && (
              <g transform={`translate(${r * 0.78} ${-r * 0.78})`}><circle r={r * 0.42} fill="#fff" /><text textAnchor="middle" dy=".36em" fontSize={r * 0.56} fontWeight={760} fill="#0c3a2c">{done[i]}</text></g>
            )}
          </g>
        )
      })}
    </svg>
  )
}
