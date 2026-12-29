// 测试用：合成一个「学生」的回答，故意说错，用来检查判得对不对
import { KokoroTTS } from 'kokoro-js'
import { env } from '@huggingface/transformers'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
env.cacheDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cache/')
const [, , file, out, voice = 'af_sky'] = process.argv
const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX-timestamped', { dtype: 'fp32', device: 'cpu' })
for (const [name, text] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))) {
  const wave = new Array(24000 * 0.4).fill(0)
  // [1.3] 表示停 1.3 秒
  for (const p of text.split(/\[([\d.]+)\]/)) {
    if (/^[\d.]+$/.test(p)) { for (let i = 0; i < +p * 24000; i++) wave.push(0); continue }
    if (!p.trim()) continue
    const a = Array.from((await tts.generate(p.trim(), { voice, speed: 0.85 })).audio)
    let b = 0, e = a.length
    while (b < e && Math.abs(a[b]) < 0.012) b++
    while (e > b && Math.abs(a[e - 1]) < 0.012) e--
    for (const v of a.slice(b, e)) wave.push(v)
  }
  for (let i = 0; i < 24000 * 0.3; i++) wave.push(0)
  const f = Float32Array.from(wave), h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + f.length * 2, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(f.length * 2, 40)
  fs.writeFileSync(path.join(out, name + '.wav'), Buffer.concat([h, Buffer.from(Int16Array.from(f, (v) => Math.max(-1, Math.min(1, v)) * 32767).buffer)]))
}
console.log('好了')
