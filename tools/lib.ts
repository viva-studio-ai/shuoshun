// 命令行工具共用：载入听写模型、读声音文件
import { spawnSync } from 'node:child_process'
import { availableParallelism } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { env } from '@huggingface/transformers'
import { Listener, RATE } from '../src/asr/listen.ts'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** jobs 是同时跑几份，核心平分 */
export function load(size: 'base' | 'tiny' = 'base', jobs = 1) {
  env.allowRemoteModels = false
  env.localModelPath = path.join(root, 'public/models/')
  return Listener.load({ model: `onnx-community/whisper-${size}.en_timestamped`, vad: 'onnx-community/silero-vad', device: 'cpu', threads: Math.max(1, Math.floor(availableParallelism() / jobs)) })
}

/** 任何声音文件 → 16k 单声道 */
export function pcm(file: string): Float32Array {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 })
  if (r.status) throw new Error(String(r.stderr))
  return new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length))
}
