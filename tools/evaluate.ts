// 准不准：拿公开的中国学习者录音（speechocean762，CC BY 4.0，OpenSLR 101）测一遍。
// 每句都有专家打的分，所以能算三件事：
//   1. 误报：专家说读得好的词，我们有多少标成了错。
//   2. 漏报：故意把原句改掉一个词（等于说的人漏了、说错了），我们有多少没发现。
//   3. 蒙混：拿别人的句子来比（等于说的是另一句话），会给几分。
// 先跑 node tools/evaluate-data.mjs 下数据，再跑 node tools/evaluate.ts [base|tiny] [b|a]
// b 是没见过的那份，说明里的数字用它；a 是定界限用的那份，成绩会偏好看。
import { fork } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { align, rescue, type Alignment } from '../src/core/align.ts'
import { scoreRepeat } from '../src/core/score.ts'
import { isFunctionWord } from '../src/core/text.ts'
import { load, pcm, root } from './lib.ts'

interface Row { i: number; text: string; total: number; fluency: number; speaker: string; words: [string, number][] }
const part = process.argv[3] ?? 'b', dir = path.join(root, 'tools/evaluate-data', part)
const rows: Row[] = JSON.parse(fs.readFileSync(path.join(dir, 'list.json'), 'utf8'))
const size = (process.argv[2] ?? 'base') as 'base' | 'tiny'

let seed = 7
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)]
const ADD = 'the a an of in to very also just really new all some on up now then at for and big good only first'.split(' ')
const SWAP: Record<string, string[]> = { in: ['on', 'at'], on: ['in', 'at'], at: ['in', 'on'], a: ['the'], the: ['a'], is: ['was'], was: ['is'], are: ['were'], were: ['are'], this: ['that'], that: ['this'], to: ['for'], for: ['to'], and: ['or'], have: ['had'], has: ['had'], will: ['would'], can: ['could'], my: ['your'], his: ['her'], her: ['his'], they: ['we'], we: ['they'], he: ['she'], she: ['he'], i: ['we'], you: ['they'], with: ['for'], of: ['for'], from: ['for'] }
const NOUN = 'library window morning coffee building garden picture station answer travel corner river winter market'.split(' ')

const TAIL = ['and put it on the table', 'before you leave the room', 'and ask for the manager', 'when the bell rings again', 'so that everyone can see it'].map((t) => t.split(' '))

const say = (ws: string[]) => { const s = ws.map((w) => (w === 'i' || w.startsWith("i'") ? 'I' + w.slice(1) : w)).join(' '); return s[0].toUpperCase() + s.slice(1) + '.' }
/** 故意改原句：等于说的人漏了、说错了。at 是被改的那几个词，录音里都没有 */
function variants(ws: string[]) {
  const n = ws.length, out: { kind: string; at: number[]; ws: string[] }[] = []
  const put = (kind: string, k: number, cut: number, add: string[]) => out.push({ kind, at: add.map((_, i) => k + i), ws: [...ws.slice(0, k), ...add, ...ws.slice(k + cut)] })
  for (let r = 0; r < 2; r++) { const k = 1 + Math.floor(rnd() * (n - 1)); put('漏一个词', k, 0, [pick(ADD.filter((x) => x !== ws[k] && x !== ws[k - 1]))]) }
  const fn = ws.map((_, k) => k).filter((k) => SWAP[ws[k]])
  if (fn.length) { const k = pick(fn); put('小词说错', k, 1, [pick(SWAP[ws[k]])]) }
  const ct = ws.map((_, k) => k).filter((k) => !isFunctionWord(ws[k]) && ws[k].length > 3)
  if (ct.length) {
    put('实词说错', pick(ct), 1, [pick(NOUN)])
    const k = pick(ct), w = ws[k]
    put('词尾说错', k, 1, [w.endsWith('s') ? w.slice(0, -1) : w.endsWith('ed') ? w.slice(0, -2) : w + 's'])
  }
  put('后半句没说', n, 0, pick(TAIL))
  if (n >= 5) {
    put('中间漏一串', 1 + Math.floor(rnd() * (n - 2)), 0, pick(TAIL))
    put('后面说成别的话', 1 + Math.floor(rnd() * (n - 4)), n, pick(TAIL))
  }
  return out
}

type Count = [hit: number, all: number]
const count = (): Count => [0, 0]
const add = (t: Count, hit: boolean) => { t[0] += +hit; t[1]++ }
/** 按专家总分分三档：说得越吃力的人，误判越多 */
const LEVELS = [['8–10', 8, 10], ['6–7', 6, 7.9], ['0–5', 0, 5.9]] as const
const tally = () => ({
  ms: 0, sec: 0, sentences: LEVELS.map(() => 0),
  /** 专家说读得好的词：标成错的、标成没听清的、不反过来问时标成错的 */
  wrong: LEVELS.map(count), unsure: LEVELS.map(count), before: LEVELS.map(count),
  /** 被标成错的词里，专家也说没读好的 */
  agree: count(),
  /** 整句没有误报 */
  clean: LEVELS.map(count), cleanBefore: LEVELS.map(count),
  /** 故意改过的：标成错的、加上没听清的 */
  caught: {} as Record<string, Count>, hinted: {} as Record<string, Count>,
  points: [] as { mine: number; expert: number }[],
  /** 说的是另一句话：给 0 分到 5 分的，各有几次；chance 是只看听写、不反过来问，也就是碰巧有词一样 */
  other: [0, 0, 0, 0, 0, 0], chance: [0, 0, 0, 0, 0, 0],
})
type Tally = ReturnType<typeof tally>

async function measure(mine: Row[], seeds: Map<Row, ReturnType<typeof variants>>): Promise<Tally> {
  const ear = await load(size, JOBS), t = tally()
  const hard = (a: Alignment, i: number) => ['miss', 'swap', 'form', 'moved'].includes(a.ref[i].status)
  for (const r of mine) {
    const ws = r.text.toLowerCase().split(/\s+/), vs = seeds.get(r)!, k = LEVELS.findIndex(([, lo, hi]) => r.total >= lo && r.total <= hi)
    const at = rows.indexOf(r), others = [37, 101].map((d) => say(rows[(at + d) % rows.length].text.toLowerCase().split(/\s+/)))
    const h = await ear.listen(pcm(path.join(dir, r.i + '.wav')), [say(ws), ...vs.map((v) => say(v.ws)), ...others])
    t.ms += h.ms; t.sec += h.sec; t.sentences[k]++
    const raw = align(say(ws), h.text), a = rescue(raw, h.clues[0]), none = (x: Alignment) => !x.ref.some((_, i) => hard(x, i)) && !x.extras.some((e) => e.kind === 'extra')
    t.points.push({ mine: scoreRepeat(a).score, expert: r.total })
    r.words.forEach(([, acc], i) => { if (hard(a, i)) add(t.agree, acc < 8); if (acc >= 8) { add(t.wrong[k], hard(a, i)); add(t.unsure[k], a.ref[i].status === 'unsure'); add(t.before[k], hard(raw, i)) } })
    add(t.clean[k], none(a)); add(t.cleanBefore[k], none(raw))
    vs.forEach((v, j) => {
      const b = rescue(align(say(v.ws), h.text), h.clues[j + 1])
      for (const i of v.at) { add((t.caught[v.kind] ??= count()), hard(b, i)); add((t.hinted[v.kind] ??= count()), b.ref[i].status !== 'ok') }
    })
    others.forEach((o, j) => { const x = align(o, h.text); t.chance[scoreRepeat(x).score]++; t.other[scoreRepeat(rescue(x, h.clues[1 + vs.length + j])).score]++ })
  }
  return t
}

const JOBS = 4
const seeds = new Map(rows.map((r) => { const ws = r.text.toLowerCase().split(/\s+/); return [r, r.total >= 6 && ws.length >= 3 ? variants(ws) : []] as const }))
if (process.send) {
  // 分出来的一份
  const k = Number(process.env.PART)
  process.send(await measure(rows.filter((_, i) => i % JOBS === k), seeds), () => process.exit(0))
} else {
  const parts = await Promise.all(Array.from({ length: JOBS }, (_, k) => new Promise<Tally>((ok, no) => {
    const p = fork(process.argv[1], process.argv.slice(2), { env: { ...process.env, PART: String(k) }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
    p.once('message', (t) => ok(t as Tally)).once('exit', (code) => { if (code) no(new Error(`第 ${k + 1} 份没跑完`)) })
  })))
  report(parts.reduce<Tally | undefined>((a, b) => merge(a, b), undefined)!)
}

/** 几份的结果加起来：数字相加，一条条的记录接上 */
function merge(a: any, b: any): any {
  if (a === undefined || b === undefined) return a ?? b
  if (typeof a === 'number') return a + b
  if (Array.isArray(a)) return a[0]?.mine !== undefined ? [...a, ...b] : a.map((x, i) => merge(x, b[i]))
  return Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, merge(a[k], b[k])]))
}

function report(t: Tally) {
  const pc = (c: Count) => `${((100 * c[0]) / Math.max(1, c[1])).toFixed(1)}%（${c[0]}/${c[1]}）`
  console.log(`${part === 'b' ? '没见过的录音' : '定界限用的录音'}，模型 whisper-${size}.en：${rows.length} 句，${new Set(rows.map((r) => r.speaker)).size} 个人`)
  LEVELS.forEach(([name], k) => {
    const g = t.points.filter((p) => p.expert >= LEVELS[k][1] && p.expert <= LEVELS[k][2])
    console.log(`专家给 ${name} 分的 ${t.sentences[k]} 句，平均估分 ${(g.reduce((s, p) => s + p.mine, 0) / g.length).toFixed(2)}`)
    console.log(`  读得好的词：标成错 ${pc(t.wrong[k])}，标成「没听清」 ${pc(t.unsure[k])}；不反过来问，标成错的是 ${pc(t.before[k])}`)
    console.log(`  整句一处误报都没有 ${pc(t.clean[k])}；不反过来问是 ${pc(t.cleanBefore[k])}`)
  })
  console.log(`被标成错的词里，专家也说没读好的 ${pc(t.agree)}`)
  console.log('故意改过原句，录音里没有的词：')
  for (const k of Object.keys(t.caught)) console.log(`  ${k}：标成错 ${pc(t.caught[k])}，加上「没听清」 ${pc(t.hinted[k])}`)
  const sum = (v: number[]) => v.reduce((s, x) => s + x, 0), most = (v: number[]) => [1, 2, 3, 4].map((s) => `${s} 分以上 ${pc([sum(v.slice(s)), sum(v)])}`).join('，')
  console.log(`说的是另一句话：${most(t.other)}`)
  console.log(`  只看听写、不反过来问（碰巧有词一样）：${most(t.chance)}`)
  const x = t.points.map((p) => p.mine), y = t.points.map((p) => p.expert), mean = (v: number[]) => v.reduce((a, b) => a + b) / v.length, mx = mean(x), my = mean(y)
  const cov = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0), dx = x.reduce((s, v) => s + (v - mx) ** 2, 0), dy = y.reduce((s, v) => s + (v - my) ** 2, 0)
  console.log(`估分和专家总分的相关：${(cov / Math.sqrt(dx * dy)).toFixed(2)}`)
}
