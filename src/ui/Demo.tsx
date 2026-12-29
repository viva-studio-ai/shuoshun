// 首页那条线：一句话念出来的样子。先顺着走，卡一下，再接着走。
import { useMemo } from 'react'

const wave = (x: number, w: number) => Math.sin((x / w) * Math.PI * 2.1 + 0.5) * 22
function path(from: number, to: number, w: number, y: number) {
  const p: string[] = []
  for (let x = from; x <= to; x += 8) p.push(`${p.length ? 'L' : 'M'}${x.toFixed(1)} ${(y + wave(x, w)).toFixed(1)}`)
  return p.join('')
}

export function Demo({ narrow }: { narrow: boolean }) {
  const d = narrow
    ? { w: 560, h: 200, y: 112, size: 41, cut: [272, 342], a: 'Aprons hang', b: 'by', hollow: 'the', c: 'door.', xa: 24, xb: 352, xh: 446 }
    : { w: 1120, h: 206, y: 112, size: 50, cut: [566, 684], a: 'The clean aprons hang', b: 'behind', hollow: 'the', c: 'door.', xa: 20, xb: 700, xh: 912 }
  const [one, two, upOne, upTwo] = useMemo(() => [
    path(-60, d.cut[0], d.w, d.y), path(d.cut[1], d.w + 80, d.w, d.y),
    path(d.xa, d.cut[0] + 40, d.w, d.y - 25), path(d.xb, d.w + 80, d.w, d.y - 25),
  ], [narrow]) // eslint-disable-line
  const mid = (d.cut[0] + d.cut[1]) / 2, my = d.y + wave(mid, d.w)
  return (
    <svg className="demo" viewBox={`0 0 ${d.w} ${d.h}`} role="img" aria-label="一句话说出来的样子：说到 behind 前面停了 1.2 秒，后面漏了一个 the">
      <defs><path id="up1" d={upOne} /><path id="up2" d={upTwo} /></defs>
      <g fill="none" stroke="#d8f36a" strokeWidth={13} strokeLinecap="round">
        <path className="draw d1" d={one} pathLength={1} />
        <path className="draw d2" d={two} pathLength={1} />
      </g>
      <g fontSize={d.size} fontWeight={600} fill="#fff">
        <text className="pop p1"><textPath href="#up1">{d.a}</textPath></text>
        <text className="pop p2"><textPath href="#up2">{d.b} <tspan fill="none" stroke="#9cc4b1" strokeWidth={1.5}>{d.hollow}</tspan> {d.c}</textPath></text>
        <text className="pop p2" x={d.xh} y={d.y + wave(d.xh, d.w) + 40} textAnchor="middle" fontSize={21} fontWeight={650} fill="#9cc4b1">漏了</text>
      </g>
      <g className="pop pz">
        <g transform={`translate(${mid} ${my})`}>
          <circle r={5} fill="#f3b32b" cx={-13} /><circle r={5} fill="#f3b32b" /><circle r={5} fill="#f3b32b" cx={13} />
          <text y={42} textAnchor="middle" fontSize={21} fontWeight={650} fill="#f3b32b">停 1.2 秒</text>
        </g>
      </g>
    </svg>
  )
}
