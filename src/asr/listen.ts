// 听：一段 16k 录音进来，出来文字、每个词的时间、哪里有人声；
// 有原句时，再反过来问一遍「录音里像不像说了这个词」。
// 网页（Worker）和命令行测试用的是同一份。
import { AutoModel, AutoProcessor, AutoTokenizer, Tensor, WhisperForConditionalGeneration } from '@huggingface/transformers'
import type { Clue } from '../core/align.ts'
import { before, settle, stopped, type Span, type TimedWord } from '../core/pauses.ts'
import { words, wordsIn, type Word } from '../core/text.ts'

export { RATE } from './rate.ts'
import { RATE } from './rate.ts'
const FRAME = 0.02 // 听写模型一格是 20 毫秒

export interface Heard {
  text: string
  words: TimedWord[]
  speech: Span[]
  /** 每句给来比对的话，每个词像不像说了。界面里只给原句一句 */
  clues: Clue[][]
  /** 录音多长，秒 */
  sec: number
  /** 算了多久，毫秒 */
  ms: number
}

type Any = any // 识别库没有把会话、注意力这些内部东西写进类型里

/** 一句话切成的字块（mark 是标点），和字块收成的词：从第 from 块到第 to 块，不含 to；text 是这几块的原样，光有标点的话 ws 是空的 */
interface Split { ids: number[]; mark: boolean[]; parts: { from: number; to: number; text: string; ws: Word[] }[] }

export interface LoadOptions {
  model: string
  vad: string
  device?: 'wasm' | 'cpu'
  /** 最多用几个线程。命令行里几份一起跑时要限一下，不然会把机器挤满 */
  threads?: number
  onProgress?: (p: { file: string; loaded: number; total: number }) => void
}

export class Listener {
  private model: Any
  private tok: Any
  private proc: Any
  private vad: Any
  /** 每句话开头固定的两个标记 */
  private pre: number[]
  /** 哪几层哪几头的注意力跟时间对得上，模型作者给的 */
  private heads: [number, number][]
  /** 表示「一句话到这里完了」的那些字块 */
  private ends: number[]

  private constructor(p: { model: Any; tok: Any; proc: Any; vad: Any; pre: number[]; heads: [number, number][] }) {
    this.model = p.model
    this.tok = p.tok
    this.proc = p.proc
    this.vad = p.vad
    this.pre = p.pre
    this.heads = p.heads
    this.ends = ['.', ',', '?', '!', '...', '-', ' -', ';', ':'].map((t) => p.tok.encode(t, { add_special_tokens: false }) as number[]).filter((x) => x.length === 1).map((x) => x[0])
    this.ends.push(p.model.generation_config.eos_token_id)
  }

  static async load({ model, vad, device = 'wasm', threads, onProgress }: LoadOptions) {
    const progress_callback = (p: Any) => {
      if (p.status === 'progress') onProgress?.({ file: p.file, loaded: p.loaded, total: p.total })
      if (p.status === 'done') onProgress?.({ file: p.file, loaded: 1, total: 1 })
    }
    const session_options = threads ? { intraOpNumThreads: threads } : {}
    const tok = await AutoTokenizer.from_pretrained(model, { progress_callback })
    const proc = await AutoProcessor.from_pretrained(model, { progress_callback })
    const m: Any = await WhisperForConditionalGeneration.from_pretrained(model, { dtype: 'q8', device, session_options, progress_callback })
    // 不给它进度回调：给了它会自己跑去 Hugging Face 问文件大小
    const v = await AutoModel.from_pretrained(vad, { config: { model_type: 'custom' } as Any, dtype: 'fp32', device, session_options })
    const g = m.generation_config
    return new Listener({ model: m, tok, proc, vad: v, pre: [g.decoder_start_token_id, g.no_timestamps_token_id], heads: g.alignment_heads })
  }

  /** 找出哪几段有人声 */
  async speech(pcm: Float32Array): Promise<Span[]> {
    const N = 512, C = 64
    let state = new Tensor('float32', new Float32Array(2 * 128), [2, 1, 128])
    const sr = new Tensor('int64', BigInt64Array.from([BigInt(RATE)]), [])
    const buf = new Float32Array(N + C)
    const prob: number[] = []
    for (let i = 0; i < pcm.length; i += N) {
      buf.copyWithin(0, N)
      buf.fill(0, C)
      buf.set(pcm.subarray(i, Math.min(i + N, pcm.length)), C)
      const r: Any = await this.vad({ input: new Tensor('float32', buf.slice(), [1, N + C]), state, sr })
      state = r.stateN
      prob.push(r.output.data[0])
    }
    const spans: Span[] = []
    let on = -1
    prob.forEach((p, i) => {
      if (on < 0 && p >= 0.5) on = i
      else if (on >= 0 && p < 0.35) { spans.push([on * N, i * N]); on = -1 }
    })
    if (on >= 0) spans.push([on * N, pcm.length])
    // 太短的空隙是换气和爆破音，不算停；太短的人声是杂音
    const out: Span[] = []
    for (const s of spans) {
      const last = out[out.length - 1]
      if (last && s[0] - last[1] < 0.2 * RATE) last[1] = s[1]
      else out.push([...s])
    }
    return out.filter((s) => s[1] - s[0] >= 0.1 * RATE).map(([a, b]) => [a / RATE, Math.min(b, pcm.length) / RATE])
  }

  /** refs 是拿来比对的原句；停了 pause 秒以上的地方，要认准停在哪个词后面 */
  async listen(pcm: Float32Array, refs: string[] = [], pause = Infinity): Promise<Heard> {
    const t0 = performance.now()
    const sec = pcm.length / RATE
    const speech = await this.speech(pcm)
    const out: Heard = { text: '', words: [], speech, sec, ms: 0, clues: refs.map((r) => words(r).map(() => ({ gap: Infinity, mute: Infinity, gain: 0 }))) }
    // 没有人声就不听写：听写模型碰到静音会自己编一句 Thank you
    if (speech.length) {
      for (const [a, b] of windows(speech, sec)) {
        const holes = speech.slice(1).map((s, i): Span => [speech[i][1] - a, s[0] - a]).filter(([x, y]) => y - x >= pause && x > 0 && y < b - a)
        const one = await this.window(pcm.subarray(Math.floor(a * RATE), Math.ceil(b * RATE)), refs, holes)
        out.words.push(...one.words.map((w) => ({ ...w, start: w.start + a, end: w.end + a })))
        out.text = (out.text + ' ' + one.text).trim()
        out.clues = out.clues.map((c, r) => c.map((x, i) => (one.clues[r][i]?.gap < x.gap ? one.clues[r][i] : x)))
      }
    }
    out.ms = Math.round(performance.now() - t0)
    return out
  }

  /** 听一段，最长 28 秒 */
  private async window(pcm: Float32Array, refs: string[], holes: Span[]) {
    const sec = pcm.length / RATE
    const { input_features } = await this.proc(pcm)
    const enc = new Tensor((await this.model.sessions.model.run({ input_features: input_features.ort_tensor })).last_hidden_state)
    const ids: Any = await this.model.generate({
      inputs: input_features, encoder_outputs: enc, return_timestamps: false,
      max_new_tokens: Math.min(220, Math.ceil(sec * 7) + 12),
    })
    const text = this.tok.decode(ids[0], { skip_special_tokens: true }).trim()
    // 原句问两遍：一遍有声音，一遍没声音。没声音也觉得像的，是模型顺着上文猜的，不是听见的
    const clues: Clue[][] = [], silence = refs.length ? this.quiet(enc, 0, sec) : undefined
    for (const r of refs) {
      const s = this.split(r), loud = await this.force(enc, s, sec, true), mute = await this.force(silence!, s, sec, true)
      clues.push(loud.map((p, i) => ({ gap: p.gap, mute: mute[i].gap, gain: p.log - mute[i].log })))
    }
    silence?.dispose()
    const said = this.split(text)
    const timed = text ? await this.force(enc, said, sec) : []
    if (text && holes.length) {
      const whole = await this.odds(enc, said), count = said.parts.map((p) => p.ws.length)
      const guess = holes.map((h) => before(timed, h))
      let n = 0
      for (const [i, h] of holes.entries()) {
        const quiet = this.quiet(enc, h[0] + 0.12, sec), cut = await this.odds(quiet, said)
        quiet.dispose()
        n = Math.max(n, stopped(cut.said.map((x, k) => Math.min(0, x - whole.said[k])), cut.end, count, guess[i]))
        settle(timed, n, h)
      }
    }
    enc.dispose()
    return { text, clues, words: timed.map(({ raw, start, end }) => ({ raw, start, end })) }
  }

  private split(sentence: string): Split {
    const text = ' ' + sentence.trim()
    const ids: number[] = this.tok.encode(text, { add_special_tokens: false })
    const pieces: string[] = this.tok.tokenize(text, { add_special_tokens: false })
    const mark = pieces.map((p) => /^[Ġ▁ ]?[^A-Za-z0-9]+$/.test(p))
    const parts: Omit<Split['parts'][0], 'ws'>[] = []
    for (let k = 0; k < ids.length;) {
      // 以空格开头的字块是新词
      let e = k + 1
      while (e < ids.length && !/^[Ġ▁ ]/.test(pieces[e])) e++
      parts.push({ from: k, to: e, text: this.tok.decode(ids.slice(k, e), { clean_up_tokenization_spaces: false }) })
      k = e
    }
    const ws = wordsIn(parts.map((p) => p.text))
    return { ids, mark, parts: parts.map((p, i) => ({ ...p, ws: ws[i] })) }
  }

  /** 拿一句现成的话走一遍解码器。只多跑一次解码，不用再听一遍录音 */
  private async decode(enc: Tensor, ids: number[]) {
    const all = [...this.pre, ...ids]
    const r: Any = await this.model({
      encoder_outputs: enc,
      decoder_input_ids: new Tensor('int64', BigInt64Array.from(all.map(BigInt)), [1, all.length]),
    })
    return { r, V: r.logits.dims[2] as number, L: r.logits.data as Float32Array, at: this.pre.length - 1 } // 第 k 个字块是由第 at+k 行猜出来的
  }

  /** 一句现成的话按着录音走，得到每个词的时间。ask 是还要问每个词离「最像的写法」差多少（gap）、有多像（log，对数） */
  private async force(enc: Tensor, { ids, mark, parts }: Split, sec: number, ask = false) {
    const { r, V, L, at } = await this.decode(enc, ids)
    const starts = this.align(r, at, ids.length, sec)
    const out: { raw: string; start: number; end: number; gap: number; log: number }[] = []
    for (const { from, to, text, ws } of parts) {
      let gap = 0, log = 0
      for (let q = from; ask && q < to; q++) {
        if (mark[q]) continue // 标点不算
        const x = like(L, V, at + q, [ids[q]])
        gap = Math.max(gap, x.gap); log += x.log
      }
      const a = starts[from], b = starts[to]
      // 一块里拆出几个词的（clean-up），把握平分，别算成好几份
      ws.forEach((w, i) => out.push({ raw: w.raw, gap, log: log / ws.length, start: a + ((b - a) * i) / ws.length, end: a + ((b - a) * (i + 1)) / ws.length }))
      if (!ws.length && out.length) { const last = out[out.length - 1]; last.end = b; last.raw += text }
    }
    dispose(r)
    return out
  }

  /** 每个词有多像（said），话在它前面就完了有多像（end，比 said 多最后一个），都是对数 */
  private async odds(enc: Tensor, { ids, mark, parts }: Split) {
    const { r, V, L, at } = await this.decode(enc, ids)
    const log = (row: number, want: number[]) => like(L, V, row, want).log
    const said = parts.map(({ from, to }) => {
      let sum = 0
      for (let q = from; q < to; q++) if (!mark[q]) sum += log(at + q, [ids[q]])
      return sum
    })
    const end = [0, ...parts.map((p) => p.to)].map((q) => log(at + q, this.ends))
    dispose(r)
    return { said, end }
  }

  /** 从第 from 秒起换成安静。模型把每段录音都补到 30 秒，补的那段就是现成的安静 */
  private quiet(enc: Tensor, from: number, sec: number): Tensor {
    const [, F, X] = enc.dims, data = (enc.data as Float32Array).slice()
    const blank = Math.min(F - 25, Math.ceil((sec + 0.6) / FRAME))
    for (let f = Math.round(from / FRAME), i = 0; f < blank; f++, i++) {
      const o = blank + (i % (F - blank))
      data.copyWithin(f * X, o * X, (o + 1) * X)
    }
    return new Tensor('float32', data, [1, F, X])
  }

  /** 用注意力给每个字块找时间：第 k 个字块从 starts[k] 开始，到 starts[k+1] 结束 */
  private align(r: Any, at: number, count: number, sec: number): number[] {
    const F = Math.max(1, Math.min(1500, Math.ceil(sec / FRAME))), T = count + 1
    const m = new Float32Array(T * F)
    for (const [layer, head] of this.heads) {
      const x = r[`cross_attentions.${layer}`]
      const [, , rows, cols] = x.dims, D = x.data as Float32Array
      const w = new Float32Array(T * F)
      for (let f = 0; f < F; f++) {
        let mean = 0
        for (let t = 0; t < T; t++) mean += D[(head * rows + at + t) * cols + f]
        mean /= T
        let sd = 0
        for (let t = 0; t < T; t++) sd += (D[(head * rows + at + t) * cols + f] - mean) ** 2
        sd = Math.sqrt(sd / T) || 1e-6
        for (let t = 0; t < T; t++) w[t * F + f] = (D[(head * rows + at + t) * cols + f] - mean) / sd
      }
      for (let t = 0; t < T; t++) for (let f = 0; f < F; f++) m[t * F + f] += median(w, t * F, F, f) / this.heads.length
    }
    // 动态规划：字块只能往后走
    const c = new Float32Array((T + 1) * (F + 1)).fill(Infinity), from = new Uint8Array((T + 1) * (F + 1)), W = F + 1
    c[0] = 0
    for (let f = 1; f <= F; f++) for (let t = 1; t <= T; t++) {
      const d = c[(t - 1) * W + f - 1], up = c[(t - 1) * W + f], left = c[t * W + f - 1]
      const best = d <= up && d <= left ? 0 : up <= left ? 1 : 2
      from[t * W + f] = best
      c[t * W + f] = (best === 0 ? d : best === 1 ? up : left) - m[(t - 1) * F + f - 1]
    }
    const starts = new Array<number>(T).fill(0)
    for (let t = T, f = F; t > 0 && f > 0;) {
      starts[t - 1] = (f - 1) * FRAME
      const b = from[t * W + f]
      if (b !== 2) t--
      if (b !== 1) f--
    }
    return starts
  }
}

/** 第 row 行里，want 这几个字块有多像（log，对数），头一个离最像的差多少（gap） */
function like(L: Float32Array, V: number, row: number, want: number[]) {
  const o = row * V
  let top = -Infinity, all = 0, hit = 0
  for (let v = 0; v < V; v++) if (L[o + v] > top) top = L[o + v]
  for (let v = 0; v < V; v++) all += Math.exp(L[o + v] - top)
  for (const v of want) hit += Math.exp(L[o + v] - top)
  return { gap: top - L[o + want[0]], log: Math.log(hit / all + 1e-30) }
}

function dispose(r: Any) { for (const t of Object.values(r) as Any[]) t?.dispose?.() }

function median(w: Float32Array, o: number, F: number, f: number) {
  const v: number[] = []
  for (let k = -3; k <= 3; k++) v.push(w[o + Math.min(F - 1, Math.max(0, f + k))])
  return v.sort((a, b) => a - b)[3]
}

/** 听写模型一次只听 30 秒。长录音挑停顿最长的地方切开，前后各留一点空。 */
export function windows(speech: Span[], sec: number, max = 28): Span[] {
  const out: Span[] = []
  let i = 0
  while (i < speech.length) {
    const a = speech[i][0]
    let j = i
    while (j + 1 < speech.length && speech[j + 1][1] - a <= max) j++
    if (j + 1 < speech.length) {
      let cut = j, best = 0
      for (let k = i; k <= j; k++) {
        const gap = speech[k + 1][0] - speech[k][1]
        if (speech[k][1] - a >= max * 0.4 && gap >= best) { best = gap; cut = k }
      }
      j = cut
    }
    // 一段人声本身就超过上限，只好硬切
    for (let s = a; s < speech[j][1]; s += max) out.push([Math.max(0, s - 0.2), Math.min(sec, Math.min(speech[j][1], s + max) + 0.3)])
    i = j + 1
  }
  return out
}
