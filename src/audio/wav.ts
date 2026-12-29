import { RATE } from '../asr/rate.ts'

/** 16k 单声道录音 → wav 文件，留着回放和导出 */
export function toWav(pcm: Float32Array, rate = RATE): ArrayBuffer {
  const b = new DataView(new ArrayBuffer(44 + pcm.length * 2))
  const s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i)) }
  s(0, 'RIFF'); b.setUint32(4, 36 + pcm.length * 2, true); s(8, 'WAVEfmt ')
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true)
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true)
  s(36, 'data'); b.setUint32(40, pcm.length * 2, true)
  for (let i = 0; i < pcm.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true)
  return b.buffer
}

/** 上面那种 wav → 录音 */
export function fromWav(wav: ArrayBuffer): Float32Array {
  const x = new Int16Array(wav.slice(44))
  return Float32Array.from(x, (v) => v / 32767)
}
