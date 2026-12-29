// 停顿标得准不准：拿停顿位置已知的录音来测。
// 录音是合成的，每句中间塞一段安静，写在 evaluate-pauses.json 里：[1.4] 是停 1.4 秒。
// 分四组：短句、短句加底噪、八句接成一条 45 秒左右的长录音、长录音加底噪。
// 先合成：cd tools/voice && npm i && node student.mjs ../evaluate-pauses.json ../evaluate-data/pauses
// 再测：  node tools/evaluate-pauses.ts [base|tiny]
import fs from 'node:fs'
import path from 'node:path'
import { RATE } from '../src/asr/rate.ts'
import { align } from '../src/core/align.ts'
import { before, PAUSE_REPEAT, type Span, type TimedWord } from '../src/core/pauses.ts'
import { words } from '../src/core/text.ts'
import { load, pcm, root } from './lib.ts'

/** 一句话：原文、停在第几个词后面、声音 */
interface Clip { text: string; k: number; sound: Float32Array }
const plan: Record<string, string> = JSON.parse(fs.readFileSync(path.join(root, 'tools/evaluate-pauses.json'), 'utf8'))
const clips: Clip[] = Object.entries(plan).map(([name, s]) => {
  const [left, right] = s.split(/\s*\[[\d.]+\]\s*/)
  return { text: `${left} ${right}`, k: words(left).length, sound: pcm(path.join(root, 'tools/evaluate-data/pauses', name + '.wav')) }
})

let seed = 7
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
/** 加一层底噪，比人声低 20 分贝，像开着窗的房间 */
function noisy(x: Float32Array) {
  const loud = x.filter((v) => Math.abs(v) > 0.01), rms = Math.sqrt(loud.reduce((s, v) => s + v * v, 0) / loud.length)
  let a = 0, b = 0, c = 0
  const n = x.map(() => { const w = rnd() * 2 - 1; a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; return a + b + c + w * 0.1848 })
  const own = Math.sqrt(n.reduce((s, v) => s + v * v, 0) / n.length)
  return x.map((v, i) => v + (n[i] / own) * rms * 0.1)
}
const gap = (sec: number) => new Float32Array(sec * RATE)
const join = (xs: Float32Array[]) => { const out = new Float32Array(xs.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of xs) { out.set(x, o); o += x.length } return out }

/** 八句一组，隔着拼：每条长录音里的句子互不相干，模型没法靠上下文猜 */
const long: Clip[][] = Array.from({ length: Math.floor(clips.length / 8) }, (_, g) => Array.from({ length: 8 }, (_, i) => clips[(g + i * Math.floor(clips.length / 8)) % clips.length]))

const ear = await load((process.argv[2] ?? 'base') as 'base' | 'tiny')

/** 这一处停顿，按原文该在第几个词后面。落在两句之间的，就是前一句说完 */
function truth(hole: Span, group: Clip[], starts: number[], speech: Span[]) {
  const mid = (hole[0] + hole[1]) / 2, c = Math.max(0, starts.findLastIndex((s) => s <= mid))
  const done = group.slice(0, c).reduce((n, x) => n + words(x.text).length, 0), end = starts[c] + group[c].sound.length / RATE
  const mine = speech.filter(([a, b]) => b > starts[c] && a < end), gaps = mine.slice(1).map((s, i): Span => [mine[i][1], s[0]])
  const big = gaps.reduce((m, g) => (g[1] - g[0] > m[1] - m[0] ? g : m), [0, 0] as Span)
  if (mid > big[0] && mid < big[1]) return done + group[c].k
  return mid < mine[0][0] ? done : mid > mine[mine.length - 1][1] ? done + words(group[c].text).length : -1
}
/** 听写可能多一个少一个词，所以拿对得上的词当桩子，看停顿在不在该在的两根桩子之间 */
function right(ws: TimedWord[], hole: Span, text: string, want: number) {
  const n = before(ws, hole)
  let lo = 0, hi = ws.length
  align(text, ws.map((w) => w.raw).join(' ')).ref.forEach((r, i) => {
    if (r.status !== 'ok' || r.hyp === undefined) return
    if (i < want) lo = Math.max(lo, r.hyp + 1)
    else hi = Math.min(hi, r.hyp)
  })
  return n >= Math.min(lo, hi) && n <= Math.max(lo, hi)
}

for (const [name, groups, dirty] of [['短句', clips.map((c) => [c]), false], ['短句加底噪', clips.map((c) => [c]), true], ['长录音', long, false], ['长录音加底噪', long, true]] as const) {
  let n = 0, hit = 0, rough = 0
  for (const g of groups) {
    const starts: number[] = [], parts: Float32Array[] = [gap(0.5)]
    for (const c of g) { starts.push(parts.reduce((s, x) => s + x.length, 0) / RATE); parts.push(c.sound, gap(0.3)) }
    const x = dirty ? noisy(join(parts)) : join(parts), text = g.map((c) => c.text).join(' ')
    const fine = await ear.listen(x, [], PAUSE_REPEAT), only = await ear.listen(x)
    for (let i = 1; i < fine.speech.length; i++) {
      const hole: Span = [fine.speech[i - 1][1], fine.speech[i][0]]
      if (hole[1] - hole[0] < PAUSE_REPEAT) continue
      const want = truth(hole, g, starts, fine.speech)
      if (want <= 0) continue
      n++
      if (right(fine.words, hole, text, want)) hit++
      if (right(only.words, hole, text, want)) rough++
    }
  }
  console.log(`${name}：${n} 处停顿，标对 ${hit} 处（${((100 * hit) / n).toFixed(1)}%）；只按词的时间是 ${rough} 处（${((100 * rough) / n).toFixed(1)}%）`)
}
