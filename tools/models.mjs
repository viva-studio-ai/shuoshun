// 把听写模型和停顿检测模型下载到 public/models/（不进 git，约 80 MB）
// 用法：node tools/models.mjs            从 Hugging Face 下载
//      node tools/models.mjs --cn       从魔搭（ModelScope）下载，国内直连更快
//      node tools/models.mjs --lite     连轻快版（whisper-tiny）一起下
// 文件的指纹记在 tools/models.lock.json，对不上就报错，不会悄悄换掉。
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(here, '../public/models')
const lockFile = path.join(here, 'models.lock.json')
const lock = fs.existsSync(lockFile) ? JSON.parse(fs.readFileSync(lockFile, 'utf8')) : {}
const cn = process.argv.includes('--cn')
const lite = process.argv.includes('--lite')

const small = ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json']
const whisper = [...small, 'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx']
const want = {
  'onnx-community/whisper-base.en_timestamped': whisper,
  ...(lite && { 'onnx-community/whisper-tiny.en_timestamped': whisper }),
  'onnx-community/silero-vad': ['onnx/model.onnx'],
}
const url = (repo, f) => cn
  ? `https://www.modelscope.cn/models/${repo}/resolve/master/${f}`
  : `https://huggingface.co/${repo}/resolve/main/${f}`

let bad = 0
for (const [repo, files] of Object.entries(want)) for (const f of files) {
  const key = `${repo}/${f}`, to = path.join(out, repo, f)
  const hash = (b) => createHash('sha256').update(b).digest('hex')
  if (fs.existsSync(to) && lock[key] === hash(fs.readFileSync(to))) { console.log('已有', key); continue }
  const r = await fetch(url(repo, f))
  if (!r.ok) { console.error(`下载失败 ${r.status} ${url(repo, f)}`); bad++; continue }
  const b = Buffer.from(await r.arrayBuffer()), h = hash(b)
  if (lock[key] && lock[key] !== h) { console.error(`指纹对不上，没有保存：${key}`); bad++; continue }
  lock[key] = h
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.writeFileSync(to, b)
  console.log('下好', key, (b.length / 1e6).toFixed(1) + ' MB')
}
fs.writeFileSync(lockFile, JSON.stringify(lock, null, 1) + '\n')
process.exit(bad ? 1 : 0)
