// 真人录音里的停顿标得准不准。真人录音没有标准答案，所以换个办法核对：
// 在我们标的停顿处真的把录音切成两半，各自单独听一遍，看前半段的最后一个词、
// 后半段的第一个词，是不是正好在我们标的位置两边。两种办法互不相干，一致才算对。
// 先跑 node tools/evaluate-data.mjs 下数据，再跑 node tools/evaluate-pauses-real.ts [base|tiny] [b|a]
import fs from 'node:fs'
import path from 'node:path'
import { RATE } from '../src/asr/rate.ts'
import { flow } from '../src/core/pauses.ts'
import { similarity, words } from '../src/core/text.ts'
import { load, pcm, root } from './lib.ts'

const MIN = 0.4 // 比界面上的半秒再短一点，多查几处
const dir = path.join(root, 'tools/evaluate-data', process.argv[3] ?? 'b')
const rows: { i: number }[] = JSON.parse(fs.readFileSync(path.join(dir, 'list.json'), 'utf8'))
const ear = await load((process.argv[2] ?? 'base') as 'base' | 'tiny')
const key = (s = '') => words(s).map((w) => w.keys.join(' ')).join(' ')
const like = (a: string, b: string) => a !== '' && (a === b || similarity(a, b) >= 0.6)

let n = 0, same = 0, off = 0
for (const r of rows) {
  const x = pcm(path.join(dir, r.i + '.wav')), speech = await ear.speech(x)
  if (!speech.some((s, i) => i && s[0] - speech[i - 1][1] >= MIN)) continue
  const h = await ear.listen(x, [], MIN), at = (i: number) => key(h.words[i]?.raw)
  for (const p of flow(h.words, h.speech, MIN).pauses) {
    const left = await ear.listen(x.subarray(0, Math.round((p.start + Math.min(0.2, p.sec / 2)) * RATE)))
    const right = await ear.listen(x.subarray(Math.round((p.start + p.sec - 0.15) * RATE)))
    if (!left.words.length || !right.words.length) continue
    n++
    const a = key(left.words[left.words.length - 1].raw), b = key(right.words[0].raw)
    if (like(at(p.after), a) || like(at(p.after + 1), b)) same++
    else if ([-2, -1, 1, 2].some((d) => like(at(p.after + d), a) && like(at(p.after + 1 + d), b))) { off++; console.log(`标偏了：${r.i} ${h.text}`) }
  }
}
console.log(`${n} 处停顿：一致 ${same} 处，标偏 ${off} 处；切开以后听成了别的话、没法比的 ${n - same - off} 处`)
