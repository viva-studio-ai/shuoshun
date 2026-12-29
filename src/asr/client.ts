// 界面这边：开线程、报下载进度、把录音交过去听。
import type { Heard } from './listen.ts'
import { RATE } from './rate.ts'
import type { Ask, Source, Tell } from './worker.ts'

export type EarState =
  | { at: 'idle' }
  | { at: 'loading'; loaded: number; total: number }
  | { at: 'ready'; threads: number; ms: number }
  | { at: 'failed'; error: string }

export type Size = 'base' | 'tiny'
/** 下载量，兆。只用来画进度条和写说明 */
export const MEGABYTES: Record<Size, number> = { base: 82, tiny: 46 }

const base = new URL(import.meta.env.BASE_URL, location.href).href
/** 先从自己的网站取；没有再去国内的魔搭，最后去 Hugging Face */
const SOURCES: Source[] = [
  // 要写成路径，不能带 http 开头：识别库见到完整网址就当成外网
  { local: new URL(base).pathname + 'models/' },
  { host: 'https://www.modelscope.cn/models/', template: '{model}/resolve/master/' },
  { host: 'https://huggingface.co/', template: '{model}/resolve/main/' },
]

/** 上次从哪个来源装上的。模型已经存在浏览器里，还从那里来，断网也装得上 */
const KEY = 'shuoshun.source'
const last = (): Partial<Record<Size, number>> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }

/** 这么多毫秒没有一点动静，就当它死了：刚开始、下载中、下完了在装、听一段（另按录音长短加） */
const QUIET = { start: 45_000, download: 30_000, install: 180_000, listen: 60_000 }

class Ear {
  state: EarState = { at: 'idle' }
  private worker?: Worker
  private subs = new Set<() => void>()
  /** 交过来还没听完的。录音留着：换了模型、线程死了重开以后，接着听 */
  private waiting = new Map<number, { pcm: Float32Array; refs: string[]; pause: number; died: number; ok: (h: Heard) => void; no: (e: Error) => void }>()
  private id = 0
  private size: Size = 'base'
  /** 每换一次模型或来源加一，旧的那次醒来发现不对就停下 */
  private turn = 0
  private timer = 0

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f) } }
  snapshot = () => this.state
  private set(s: EarState) { this.state = s; this.subs.forEach((f) => f()) }

  load(size: Size = this.size) {
    if (size === this.size && (this.state.at === 'loading' || this.state.at === 'ready')) return
    this.size = size
    this.set({ at: 'loading', loaded: 0, total: 0 })
    void navigator.storage?.persist?.().catch(() => {}) // 请浏览器别随便清掉模型
    const first = last()[size], all = SOURCES.map((_, i) => i)
    void this.start(size, first === undefined ? all : [first, ...all.filter((i) => i !== first)], '')
  }

  private async start(size: Size, [from, ...rest]: number[], error: string) {
    const me = ++this.turn
    this.worker?.terminate()
    clearTimeout(this.timer)
    if (from === undefined) {
      this.set({ at: 'failed', error })
      // 哪里都下不到，等着的都退回去，别让人干等。录音在外面存着，回头能补
      for (const p of this.waiting.values()) p.no(new Error(error))
      this.waiting.clear()
      return
    }
    // 自己网站上有没有放模型，先问一声。上次就是从这装的不用问，断网时也问不到
    if (from === 0 && last()[size] !== 0) {
      const r = await fetch(`${base}models/${repo(size)}/config.json`, { method: 'HEAD', signal: AbortSignal.timeout(8000) }).catch(() => null)
      if (me !== this.turn) return
      if (!r?.ok || /html/.test(r.headers.get('content-type') ?? '')) return void this.start(size, rest, '网站上没有放听写模型')
    }
    const w = (this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }))
    const fail = (x: string) => {
      if (me !== this.turn) return
      if (this.state.at === 'ready') return this.crash(x)
      console.warn(`听写模型没从第 ${from + 1} 个来源装上，换下一个：${x}`)
      void this.start(size, rest, x)
    }
    const expect = (ms: number) => this.expect(ms, () => fail('等了很久没有动静'))
    expect(QUIET.start)
    w.onerror = (e) => fail(e.message || '听写线程没启动起来')
    w.onmessage = (e: MessageEvent<Tell>) => {
      const m = e.data
      if (me !== this.turn) return
      if (m.type === 'progress') {
        expect(m.loaded < m.total ? QUIET.download : QUIET.install)
        this.set({ at: 'loading', loaded: m.loaded, total: m.total })
      } else if (m.type === 'failed') fail(m.error)
      else if (m.type === 'ready') {
        try { localStorage.setItem(KEY, JSON.stringify({ ...last(), [size]: from })) } catch { /* 无痕模式存不了，下次多问一声就是 */ }
        this.set({ at: 'ready', threads: m.threads, ms: m.ms })
        this.watch = () => { const p = this.first(); if (p) expect(QUIET.listen + (p[1].pcm.length / RATE) * 6000); else clearTimeout(this.timer) }
        for (const id of this.waiting.keys()) this.ask(id)
        this.watch()
      } else {
        const p = this.waiting.get(m.id)
        this.waiting.delete(m.id)
        this.watch()
        if (m.type === 'heard') p?.ok(m.heard)
        else p?.no(new Error(m.error))
      }
    }
    this.send({ type: 'load', model: repo(size), vad: 'onnx-community/silero-vad', source: SOURCES[from], ort: { mjs: base + 'ort/ort-wasm-simd-threaded.mjs', wasm: base + 'ort/ort-wasm-simd-threaded.wasm' } })
  }

  /** 听写线程死了，或者半天没回音。正在听的那段再给一次机会，还不行就算没听成，别拖着后面的 */
  private crash(error: string) {
    const p = this.first()
    if (p && ++p[1].died > 1) { this.waiting.delete(p[0]); p[1].no(new Error(error)) }
    this.turn++
    this.worker?.terminate()
    clearTimeout(this.timer)
    this.set({ at: 'failed', error })
    if (this.waiting.size) this.load()
  }
  private first = () => this.waiting.entries().next().value
  private watch = () => {}
  /** 从现在起数，ms 毫秒没有新动静就叫 lost。平板锁屏时线程也停着，醒来时不算，重新数 */
  private expect(ms: number, lost: () => void) {
    clearTimeout(this.timer)
    const due = Date.now() + ms
    this.timer = window.setTimeout(() => (Date.now() - due > 5000 ? this.expect(ms, lost) : lost()), ms)
  }

  private send(m: Ask) { this.worker!.postMessage(m) }
  private ask(id: number) { const { pcm, refs, pause } = this.waiting.get(id)!; this.send({ type: 'listen', id, pcm, refs, pause }) }

  /**
   * 听一段。refs 是原句，拿来比对；停了 pause 秒以上的地方会认准停在哪个词后面。
   * 模型还在下载也可以先交过来，装好了接着听。实在下不来、听不成，会报错，不会一直没有回音。
   */
  listen(pcm: Float32Array, refs: string[], pause: number): Promise<Heard> {
    return new Promise((ok, no) => {
      const id = ++this.id
      this.waiting.set(id, { pcm, refs, pause, died: 0, ok, no })
      if (this.state.at === 'ready') { this.ask(id); if (this.waiting.size === 1) this.watch() }
      else if (this.state.at !== 'loading') this.load()
    })
  }
}
const repo = (s: Size) => `onnx-community/whisper-${s}.en_timestamped`

export const ear = new Ear()
