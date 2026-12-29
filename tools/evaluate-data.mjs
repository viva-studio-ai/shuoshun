// 下载评测用的真人录音：speechocean762，中国学习者读英语，每个词都有五位专家打的分。
// 出处 https://www.openslr.org/101/ ，CC BY 4.0。这里从 Hugging Face 上的副本 mispeech/speechocean762 按条取，不用下整包。
//
// 取两份，人不重复：
//   a 定界限用的：判「算错」还是「没听清」的界限，是看着这份调的
//   b 没见过的：调完以后才拿来考，说明里的数字以它为准
// 取法固定：每隔 23 条取 4 条，只要 14 岁以上的人。
//
// 用法：node tools/evaluate-data.mjs，存在 tools/evaluate-data/（不进 git，约 60 MB）。
// 对方会限流，要取好几分钟；断了再跑一次，会接着取。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'evaluate-data')
const PARTS = { a: 'test', b: 'train' } // 数据集自己分的两半，说话的人不重复。我们不训练模型，名字没有别的意思
const TOTAL = 2500

async function get(url) {
  for (let k = 1; ; k++) {
    let wait = 2 * k, why
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) })
      if (r.ok) return r
      why = r.status
      if (r.status === 429) wait = Math.max(Number(r.headers.get('retry-after')) || 0, 20 * k) // 对方嫌太快了，多等等
    } catch (x) { why = x.message }
    if (k === 8) throw new Error(`取不到 ${url.slice(0, 120)}：${why}`)
    await new Promise((ok) => setTimeout(ok, wait * 1000))
  }
}

for (const [name, split] of Object.entries(PARTS)) {
  const dir = path.join(root, name), rows = path.join(dir, 'rows.json')
  fs.mkdirSync(dir, { recursive: true })
  const done = fs.existsSync(rows) ? JSON.parse(fs.readFileSync(rows, 'utf8')) : {} // 每个起点取到的几句
  for (let o = 5; o < TOTAL; o += 23) {
    if (done[o]) continue
    const page = await (await get(`https://datasets-server.huggingface.co/rows?dataset=mispeech%2Fspeechocean762&config=default&split=${split}&offset=${o}&length=4`)).json()
    done[o] = []
    for (const { row_idx: i, row } of page.rows) {
      if (Number(row.age) < 14) continue
      const file = path.join(dir, `${i}.wav`)
      if (!fs.existsSync(file)) fs.writeFileSync(file, Buffer.from(await (await get(row.audio[0].src)).arrayBuffer()))
      done[o].push({ i, text: row.text, total: Number(row.total), fluency: Number(row.fluency), speaker: row.speaker, words: row.words.map((w) => [w.text, w.accuracy]) })
    }
    fs.writeFileSync(rows, JSON.stringify(done))
  }
  const list = Object.values(done).flat().sort((x, y) => x.i - y.i)
  fs.writeFileSync(path.join(dir, 'list.json'), JSON.stringify(list))
  console.log(`${name}：${list.length} 句，${new Set(list.map((x) => x.speaker)).size} 个人`)
}
