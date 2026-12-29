// 让听写模型把 public/audio 里的配音听一遍，和题目对不上的列出来，人再去听那几条。
// 用法：node tools/check-voice.ts [只查哪些，如 repeat/cafe]
import fs from 'node:fs'
import path from 'node:path'
import { align, rescue } from '../src/core/align.ts'
import { flow } from '../src/core/pauses.ts'
import { load, pcm, root } from './lib.ts'

const dir = path.join(root, 'public/audio')
const index: Record<string, { text: string }> = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'))
const only = process.argv.slice(2)
const keys = Object.keys(index).filter((k) => !only.length || only.some((o) => k.startsWith(o)))
const ear = await load()
let bad = 0, ms = 0, sec = 0
for (const k of keys) {
  const { text } = index[k]
  const h = await ear.listen(pcm(path.join(dir, k + '.mp3')), [text])
  ms += h.ms; sec += h.sec
  const a = rescue(align(text, h.text), h.clues[0])
  const wrong = a.ref.filter((x) => x.status !== 'ok'), extra = a.extras
  if (only.length) console.log(k, h.text, '\n   ', h.words.map((w) => `${w.raw}@${w.start.toFixed(2)}`).join(' '), '| 人声', h.speech.map((s) => s.map((v) => v.toFixed(2)).join('-')).join(' '), '|', flow(h.words, h.speech, 0.3))
  if (!wrong.length && !extra.length) continue
  bad++
  console.log(`✗ ${k}\n   题目 ${text}\n   听成 ${h.text}\n   ${wrong.map((x) => `${x.raw}→${x.status}${x.heard ? '(' + x.heard + ')' : ''}`).join(' ')} ${extra.map((e) => '+' + e.raw).join(' ')}`)
}
console.log(`查了 ${keys.length} 条，对不上 ${bad} 条；录音 ${sec.toFixed(0)} 秒，用了 ${(ms / 1000).toFixed(0)} 秒`)
