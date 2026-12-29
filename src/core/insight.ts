// 做完一套以后，挑几件最值得知道的事说。只说数得出来的，不猜原因。
import type { Alignment } from './align.ts'
import type { Flow } from './pauses.ts'
import { words } from './text.ts'

export interface Done { text: string; a: Alignment; flow: Flow; score: number }

export interface Insight {
  /** 漏掉或说错的小词，多的在前 */
  small: { word: string; n: number }[]
  endings: number
  content: number
  /** 停得最久的一下 */
  pause?: { i: number; word: string; sec: number }
  /** ok 个词以内都说得全，到 from 个词开始漏 */
  reach?: { ok: number; from: number }
}

export function insight(items: (Done | undefined)[]): Insight {
  const small = new Map<string, number>()
  let endings = 0, content = 0
  let pause: Insight['pause']
  items.forEach((d, i) => {
    if (!d) return
    for (const w of d.a.ref) {
      if (w.status === 'form') endings++
      else if (w.status === 'miss' || w.status === 'swap') {
        if (w.fn) { const k = w.raw.toLowerCase().replace(/[^a-z']/g, ''); small.set(k, (small.get(k) ?? 0) + 1) } else content++
      }
    }
    for (const p of d.flow.pauses) if (p.sec >= 0.8 && p.sec > (pause?.sec ?? 0)) {
      const at = d.a.ref.findLast((w) => w.hyp !== undefined && w.hyp <= p.after)
      if (at) pause = { i, sec: p.sec, word: at.raw.replace(/[^A-Za-z']/g, '') }
    }
  })
  const by = items.filter((d) => d !== undefined).map((d) => ({ n: words(d.text).length, good: d.score >= 4 })).sort((a, b) => a.n - b.n)
  const bad = by.find((d) => !d.good)
  const ok = bad ? by.filter((d) => d.good && d.n < bad.n) : []
  return {
    small: [...small].map(([word, n]) => ({ word, n })).sort((a, b) => b.n - a.n),
    endings, content, pause,
    ...(bad && ok.length >= 2 && { reach: { ok: ok[ok.length - 1].n, from: bad.n } }),
  }
}
