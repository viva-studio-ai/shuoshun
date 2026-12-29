// 给 content/ 里的题目生成配音，写到 public/audio/<类型>/<套>/<序号>.mp3
// 用法：cd tools/voice && npm install && node gen.mjs [类型/套 …]   需要本机有 ffmpeg
// 已经生成过、文字和嗓子都没变的不会重做（记录在 public/audio/index.json）。
// 有的词一个写法两个读音，配音会念错（bow、close）。在题目里加一项 say，写成读音对的样子（bough、cloze），只用来念。
import { KokoroTTS } from 'kokoro-js'
import { env } from '@huggingface/transformers'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const outDir = path.join(root, 'public/audio')
env.cacheDir = path.join(here, 'cache/')

const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'content', f), 'utf8'))
const only = process.argv.slice(2)
// 旁白和说话的人用不同性别的嗓子，一听就分得出来
const narrator = (voice) => (voice[1] === 'f' ? 'am_fenrir' : 'af_sarah')

// 语速：入门慢一点，越难越接近平时说话
const PACE = { 1: 0.84, 2: 0.89, 3: 0.94 }

const jobs = []
for (const s of read('repeat.json')) {
  jobs.push({ key: `repeat/${s.id}/scene`, text: s.scene, voice: narrator(s.voice), speed: 0.9 })
  s.items.forEach((x, i) => jobs.push({ key: `repeat/${s.id}/${i + 1}`, text: x.text, say: x.say, voice: s.voice, speed: PACE[s.level] }))
}
for (const s of read('interview.json')) {
  jobs.push({ key: `interview/${s.id}/scene`, text: s.scene, voice: narrator(s.voice), speed: 0.9 })
  s.questions.forEach((q, i) => jobs.push({ key: `interview/${s.id}/${i + 1}`, text: q.text, say: q.say, voice: s.voice, speed: 0.9 }))
}

/** 合成的办法变了就加一，全部重做 */
const VERSION = 3
const indexFile = path.join(outDir, 'index.json')
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : {}
const todo = jobs.filter((j) => {
  if (only.length && !only.some((o) => j.key.startsWith(o))) return false
  const old = index[j.key]
  return only.length || !old || old.v !== VERSION || old.text !== j.text || old.say !== j.say || old.voice !== j.voice || old.speed !== j.speed || !fs.existsSync(path.join(outDir, j.key + '.mp3'))
})
for (const k of Object.keys(index)) if (!jobs.some((j) => j.key === k)) {
  delete index[k]
  fs.rmSync(path.join(outDir, k + '.mp3'), { force: true })
}
console.log(`共 ${jobs.length} 条，要做 ${todo.length} 条`)

const RATE = 24000
const FRAME = 600 // 模型报时长的单位，25 毫秒
const PAUSE = 0.32 // 句子之间停多久
/** 模型在一段话的头尾容易带出杂音，英音的嗓子尤其明显；夹在中间的句子就干净。所以前后各垫一句，合成完再剪掉 */
const BEFORE = 'Now listen carefully to this one.', AFTER = 'Then we can take a short break.'
const SOUND = /[^\s$.,?!;:—…"“”()]/
const sentences = (text) => text.split(/(?<=[.?!])\s+/)

/** 念一段，返回声音、每一格的响度，和每个句号问号那里的安静从哪格到哪格 */
async function say(text, voice, speed) {
  await tts.generate(text, { voice, speed })
  const wave = out.waveform.data, sound = tok.model.convert_ids_to_tokens(Array.from(ids.data, Number))
  let sum = 0
  const at = Array.from(out.durations.data, (d) => { const from = sum; sum += Math.max(1, Math.round(Number(d))); return from })
  const loud = Array.from({ length: Math.floor(wave.length / FRAME) }, (_, k) => { let s = 0; for (let i = k * FRAME; i < (k + 1) * FRAME; i++) s += wave[i] * wave[i]; return Math.sqrt(s / FRAME) > 0.002 })
  const gaps = []
  sound.forEach((c, i) => {
    const next = sound.findIndex((x, k) => k > i && SOUND.test(x))
    if (!/[.?!]/.test(c) || next < 0) return
    let last = i
    while (!SOUND.test(sound[last])) last--
    let best = [0, 0]
    for (let k = at[last], from = k; k <= at[next] + 1; k++) {
      if (loud[k]) from = k + 1
      else if (k + 1 - from > best[1] - best[0]) best = [from, k + 1]
    }
    gaps.push(best)
  })
  return { wave, loud, gaps }
}

/** 念一道题。几句话的整段一起念，语气才连得上；句子之间换成一样长的干净的安静 */
async function speak(text, voice, speed) {
  const n = sentences(text).length, clear = (gaps, k) => gaps.length === k && gaps.every(([a, b]) => b - a >= 2)
  let wave, cuts
  if (n > 1 || voice[0] === 'b') {
    const r = await say(`${BEFORE} ${text} ${AFTER}`, voice, speed)
    if (clear(r.gaps, n + 1)) { wave = r.wave; cuts = r.gaps }
  }
  if (!wave) {
    const r = await say(text, voice, speed)
    if (!clear(r.gaps, n - 1)) { // 句子之间没停开，只好一句一句念
      let res = []
      for (const x of sentences(text)) res = res.concat(res.length ? new Array(PAUSE * RATE - 3600).fill(0) : [], await speak(x, voice, speed)) // 每句头尾已经留了 0.15 秒
      return res
    }
    wave = r.wave
    cuts = [[0, r.loud.indexOf(true)], ...r.gaps, [r.loud.lastIndexOf(true) + 1, r.loud.length]]
  }
  const quiet = (sec) => new Array(Math.round(sec * RATE)).fill(0), res = quiet(0.03)
  for (const [k, sentence] of sentences(text).entries()) {
    const a = Math.max(0, (cuts[k][1] - 0.5) * FRAME), end = Math.min(wave.length, (cuts[k + 1][0] + 1) * FRAME)
    const [from, b] = fade(wave, a, end, /(f|ph|gh|th|ve)\W*$/i.test(sentence) ? 0.25 : 0.12)
    if (k) res.push(...quiet(PAUSE))
    for (let i = a; i < b; i++) res.push(wave[i] * Math.min(1, (i - a) / 240, (b - i) / Math.max(480, b - from)))
  }
  return [...res, ...quiet(0.12)]
}
/** 有的嗓子说完了还拖一截沙沙的底噪，直接剪断，听着像多了半个音。所以从最后一个响的地方起，sec 秒里慢慢淡掉 */
function fade(wave, a, end, sec) {
  const n = 240, loud = (i) => { let s = 0; for (let j = i; j < i + n; j++) s += wave[j] * wave[j]; return Math.sqrt(s / n) }
  const all = []
  for (let i = a; i + n <= end; i += n) all.push(loud(i))
  const usual = all.filter((x) => x > 0.01), limit = 0.12 * Math.sqrt(usual.reduce((s, x) => s + x * x, 0) / Math.max(1, usual.length)) // 比平时说话小 18 分贝
  const from = a + (all.findLastIndex((x) => x > limit) + 1) * n
  return [from, Math.min(end, from + sec * RATE)]
}
function level(a) {
  let s = 0, n = 0, p = 0
  for (const v of a) { const m = Math.abs(v); if (m > p) p = m; if (m > 0.01) { s += v * v; n++ } }
  const g = Math.min(0.13 / Math.sqrt(s / Math.max(1, n)), 0.89 / p)
  return a.map((v) => v * g)
}
function encode(a, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  return new Promise((ok, no) => {
    const f = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', '-map_metadata', '-1', file])
    f.on('error', no); f.on('close', (c) => (c ? no(new Error('ffmpeg ' + c)) : ok()))
    f.stdin.end(Buffer.from(Float32Array.from(a).buffer))
  })
}

const save = () => fs.writeFileSync(indexFile, JSON.stringify(Object.fromEntries(jobs.filter((j) => index[j.key]).map((j) => [j.key, index[j.key]])), null, 1))
let tts, tok, ids, out
if (todo.length) {
  // 这一版除了声音，还会报每个音占多长
  tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX-timestamped', { dtype: 'fp32', device: 'cpu' })
  const model = tts.model
  tok = tts.tokenizer
  tts.tokenizer = (p, o) => { const r = tok(p, o); ids = r.input_ids; return r }
  tts.model = async (x) => (out = await model(x))
  let done = 0
  for (const j of todo) {
    const w = level(await speak(j.say ?? j.text, j.voice, j.speed))
    await encode(w, path.join(outDir, j.key + '.mp3'))
    index[j.key] = { text: j.text, say: j.say, voice: j.voice, speed: j.speed, sec: +(w.length / RATE).toFixed(2), v: VERSION }
    if (++done % 40 === 0) console.log(`做好 ${done} 条`)
    save() // 断在半路也不用从头来
  }
}
save()
console.log('完成')
