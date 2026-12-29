// 放题目、响提示音、录音。整个练习共用一个，进练习时打开，出来时关掉。
import { RATE } from '../asr/rate.ts'
import workletUrl from './recorder.worklet.js?url'

export class MicError extends Error {
  readonly kind: 'denied' | 'missing' | 'insecure' | 'other'
  constructor(kind: MicError['kind'], cause?: unknown) {
    super(kind, { cause })
    this.kind = kind
  }
}

/** 放到一半、录到一半断了：away 切去了别处（来电、锁屏、换应用），mic 麦克风没了（拔耳机） */
export type Lost = 'away' | 'mic'

export interface Take {
  /** 停下来，拿到 16k 的录音 */
  stop(): Promise<Float32Array>
}

const audioSession = (type: string) => {
  const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession
  if (s) try { s.type = type } catch { /* 老系统不认，不影响 */ }
}

export class Engine {
  private ctx: AudioContext
  private stream: MediaStream | null
  private tap: AudioWorkletNode | null = null
  private playing: { node: AudioBufferSourceNode; end: () => void } | null = null
  private sink: ((x: Float32Array) => void) | null = null
  private buffers = new Map<string, Promise<AudioBuffer>>()
  /** 正放着、正录着的时候断了会叫它 */
  onLost: (why: Lost) => void = () => {}

  private constructor(ctx: AudioContext, stream: MediaStream | null) {
    this.ctx = ctx
    this.stream = stream
    const lost = (why: Lost) => { if (this.playing || this.sink) { this.stop(); this.sink = null; this.onLost(why) } }
    ctx.onstatechange = () => { if (ctx.state !== 'running') lost('away') }
    stream?.getAudioTracks()[0]?.addEventListener('ended', () => lost('mic'))
    this.seen = () => { if (stream) document.hidden ? lost('away') : this.stayAwake() }
    document.addEventListener('visibilitychange', this.seen)
    this.seen()
  }
  private seen: () => void
  /** 练的时候手不碰屏幕，别让平板自己锁屏。切走再回来要重新申请 */
  private stayAwake() {
    void navigator.wakeLock?.request('screen').then((l) => (this.ctx.state === 'closed' ? l.release() : void (this.lock = l))).catch(() => {})
  }
  private lock?: WakeLockSentinel

  private stuck = false
  /** 还能不能接着用。麦克风断过、声音通道叫不醒，就要重新打开 */
  get alive() { return !this.stuck && this.ctx.state !== 'closed' && (!this.stream || this.stream.getAudioTracks()[0]?.readyState === 'live') }

  /** 要在手指点下去的那一刻调用，不然 iPad 不让出声、也不让开麦克风 */
  static async open(withMic = true): Promise<Engine> {
    if (!withMic) {
      audioSession('playback')
      const ctx = new AudioContext()
      await ctx.resume()
      return new Engine(ctx, null)
    }
    if (!navigator.mediaDevices?.getUserMedia) throw new MicError('insecure')
    audioSession('play-and-record')
    // 先开麦克风再建声音通道：iPad 上反过来会变调
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        // 放题和录音不会同时进行，不需要消回声；开着它 iPad 会把音量压得很低
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true },
      })
    } catch (e) {
      const n = (e as DOMException).name
      throw new MicError(n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : n === 'NotFoundError' ? 'missing' : 'other', e)
    }
    const ctx = new AudioContext({ latencyHint: 'interactive' })
    const me = new Engine(ctx, stream)
    try {
      await ctx.resume()
      await ctx.audioWorklet.addModule(workletUrl)
      me.tap = new AudioWorkletNode(ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 1 })
      me.tap.port.onmessage = (e) => me.sink?.(e.data)
      const mute = new GainNode(ctx, { gain: 0 }) // 接到输出上它才会转，但不让人听见自己
      ctx.createMediaStreamSource(stream).connect(me.tap).connect(mute).connect(ctx.destination)
    } catch (e) {
      me.close()
      throw new MicError('other', e)
    }
    return me
  }

  close() {
    document.removeEventListener('visibilitychange', this.seen)
    void this.lock?.release().catch(() => {})
    this.stop()
    this.sink = null
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    void this.ctx.close().catch(() => {})
    audioSession('auto')
  }

  /** 切到别的应用再回来，声音通道可能被系统停了。iPad 上有时怎么叫都不醒，不能一直等 */
  async wake() {
    if (this.stream && document.hidden) throw new Error('人不在这个页面上')
    if (this.ctx.state === 'running') return
    await Promise.race([this.ctx.resume(), new Promise((ok) => setTimeout(ok, 1500))])
    if ((this.stuck = this.ctx.state as string !== 'running')) throw new Error('声音通道没醒过来')
  }

  load(url: string): Promise<AudioBuffer> {
    let p = this.buffers.get(url)
    if (!p) {
      p = fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.arrayBuffer() }).then((b) => this.ctx.decodeAudioData(b))
      p.catch(() => this.buffers.delete(url))
      this.buffers.set(url, p)
    }
    return p
  }

  /** 存着的录音 → 能放的声音。解码会把原件拿走，所以给它一份拷贝 */
  decode(wav: ArrayBuffer): Promise<AudioBuffer> {
    return this.ctx.decodeAudioData(wav.slice(0))
  }

  /** 放一段，放完或被打断都会回来；被打断时返回 false。放不动会报错 */
  async play(what: AudioBuffer | string, o: { from?: number; to?: number; onTime?: (t: number) => void } = {}): Promise<boolean> {
    this.stop()
    await this.wake()
    const buf = typeof what === 'string' ? await this.load(what) : what
    this.stop()
    const node = new AudioBufferSourceNode(this.ctx, { buffer: buf })
    node.connect(this.ctx.destination)
    const from = Math.max(0, o.from ?? 0), dur = Math.max(0.05, (o.to ?? buf.duration) - from)
    return new Promise((ok, no) => {
      let raf = 0
      const t0 = this.ctx.currentTime
      // 来过电话的 iPad 上，声音通道会看着还在走、其实不出声也不报错。早该放完了还没动静，就当它坏了
      const late = setTimeout(() => { this.stuck = true; no(new Error('放了半天没放完')); this.stop() }, (dur + 3) * 1000)
      const finish = (whole: boolean) => {
        cancelAnimationFrame(raf); clearTimeout(late)
        node.onended = null
        if (this.playing?.node === node) this.playing = null
        ok(whole)
      }
      this.playing = { node, end: () => { try { node.stop() } catch { /* 还没开始 */ } finish(false) } }
      node.onended = () => finish(true)
      node.start(0, from, dur)
      if (o.onTime) {
        const tick = () => { o.onTime!(from + this.ctx.currentTime - t0); raf = requestAnimationFrame(tick) }
        raf = requestAnimationFrame(tick)
      }
    })
  }

  stop() {
    const p = this.playing
    this.playing = null
    p?.end()
  }

  /** 「嘀」一声，响完才回来 */
  async beep() {
    await this.wake()
    const t = this.ctx.currentTime + 0.02
    const osc = new OscillatorNode(this.ctx, { frequency: 880 })
    const g = new GainNode(this.ctx, { gain: 0 })
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.25, t + 0.01)
    g.gain.setValueAtTime(0.25, t + 0.13)
    g.gain.linearRampToValueAtTime(0, t + 0.16)
    osc.connect(g).connect(this.ctx.destination)
    osc.start(t)
    osc.stop(t + 0.18)
    await new Promise<void>((ok) => { osc.onended = () => ok(); setTimeout(ok, 400) })
  }

  /** 开始录。onLevel 每一小批报一次音量（0–1）和录了多久。录到一半断了，停下时拿到的就是半截 */
  record(onLevel: (level: number, sec: number) => void): Take {
    const parts: Float32Array[] = []
    const rate = this.ctx.sampleRate
    let n = 0
    this.sink = (x) => {
      parts.push(x)
      n += x.length
      let s = 0
      for (const v of x) s += v * v
      onLevel(Math.sqrt(s / x.length), n / rate)
    }
    return {
      stop: async () => {
        this.sink = null
        const all = new Float32Array(n)
        let o = 0
        for (const p of parts) { all.set(p, o); o += p.length }
        return resample(all, rate)
      },
    }
  }
}

async function resample(x: Float32Array, from: number): Promise<Float32Array> {
  if (!x.length || from === RATE) return x
  const off = new OfflineAudioContext(1, Math.ceil((x.length * RATE) / from), RATE)
  const b = off.createBuffer(1, x.length, from)
  b.getChannelData(0).set(x)
  const s = off.createBufferSource()
  s.buffer = b
  s.connect(off.destination)
  s.start()
  return (await off.startRendering()).getChannelData(0).slice()
}

/**
 * 说完了自己停。先听环境有多吵，再等人开口，开口以后安静了一阵才算说完。
 * 说得还不够长时多等一会儿，免得把人想词的工夫当成说完了。
 */
export function autoStop(expectSec: number, done: () => void) {
  let floor = 0.01, spoke = 0, quietFrom = 0, last = 0, fired = false
  return (level: number, sec: number) => {
    const dt = sec - last
    last = sec
    if (level < floor) floor = level * 0.5 + floor * 0.5
    else floor = Math.min(0.05, floor * 1.004)
    const talking = level > Math.max(0.012, floor * 3)
    if (talking) { spoke += dt; quietFrom = sec }
    const wait = spoke > expectSec * 0.6 ? 1.6 : 3.2
    if (!fired && spoke > 0.25 && sec - quietFrom > wait) { fired = true; done() }
  }
}
