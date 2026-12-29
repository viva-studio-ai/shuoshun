// 听写在单独的线程里跑，界面不会卡。
import { env } from '@huggingface/transformers'
import { Listener } from './listen.ts'

export type Ask =
  | { type: 'load'; model: string; vad: string; ort: { mjs: string; wasm: string }; source: Source }
  | { type: 'listen'; id: number; pcm: Float32Array; refs: string[]; pause: number }
export type Source = { local: string } | { host: string; template: string }
export type Tell =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; threads: number; ms: number }
  | { type: 'failed'; error: string }
  | { type: 'heard'; id: number; heard: import('./listen.ts').Heard }
  | { type: 'error'; id: number; error: string }

const tell = (m: Tell) => (self as unknown as Worker).postMessage(m)
let ear: Listener | undefined
let queue: Promise<unknown> = Promise.resolve()

self.onmessage = (e: MessageEvent<Ask>) => {
  const m = e.data
  if (m.type === 'load') queue = queue.then(() => load(m)).catch((x) => tell({ type: 'failed', error: String(x?.message ?? x) }))
  // 一段一段来，别同时算
  else queue = queue.then(async () => {
    if (!ear) throw new Error('听写模型还没装好')
    tell({ type: 'heard', id: m.id, heard: await ear.listen(m.pcm, m.refs, m.pause) })
  }).catch((x) => tell({ type: 'error', id: m.id, error: String(x?.message ?? x) }))
}

async function load(m: Extract<Ask, { type: 'load' }>) {
  const t0 = performance.now()
  const wasm = env.backends.onnx.wasm!
  // 网页带了「跨源隔离」才能多线程；没有也能用，慢一些
  const threads = self.crossOriginIsolated ? Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2))) : 1
  wasm.numThreads = threads
  wasm.wasmPaths = m.ort
  if ('local' in m.source) {
    env.allowLocalModels = true
    env.allowRemoteModels = false
    env.localModelPath = m.source.local
  } else {
    env.allowLocalModels = false
    env.allowRemoteModels = true
    env.remoteHost = m.source.host
    env.remotePathTemplate = m.source.template
  }
  const files = new Map<string, [number, number]>()
  ear = await Listener.load({
    model: m.model, vad: m.vad,
    onProgress: (p) => {
      const old = files.get(p.file)
      files.set(p.file, p.total === 1 && old ? [old[1], old[1]] : [p.loaded, p.total])
      let loaded = 0, total = 0
      for (const [a, b] of files.values()) { loaded += a; total += b }
      tell({ type: 'progress', loaded, total })
    },
  })
  tell({ type: 'ready', threads, ms: Math.round(performance.now() - t0) })
}
