// 把 dist/ 放到局域网里，给手机、平板试用。
// 用法：node tools/serve.mjs            http，只给本机用，端口 5210
//      node tools/serve.mjs --lan      https，同一个 Wi-Fi 下的设备都能开，端口 5443
// 端口被占了就自己定：PORT=8000 node tools/serve.mjs
// 浏览器只在 https 下才让用麦克风，所以 --lan 会现做一张自签的证书（放在 certs/，不进 git）。
// 第一次打开时浏览器会提醒「不安全」，选继续访问就行；这只用于自己家里试。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')
const lan = process.argv.includes('--lan')
const port = Number(process.env.PORT) || (lan ? 5443 : 5210)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.onnx': 'application/octet-stream' }

function handle(req, res) {
  const head = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'X-Content-Type-Options': 'nosniff' }
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, head).end()
  let file, st
  try { // 网址写坏了（比如夹着空字符）就回 400，别让整个服务倒掉
    file = path.join(dist, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)))
    if (file !== dist && !file.startsWith(dist + path.sep)) return res.writeHead(403, head).end()
    st = fs.statSync(file, { throwIfNoEntry: false })
    if (st?.isDirectory()) { file = path.join(file, 'index.html'); st = fs.statSync(file, { throwIfNoEntry: false }) }
  } catch { return res.writeHead(400, head).end() }
  if (!st) return res.writeHead(404, head).end('没有这个文件')
  const tag = `"${st.size}-${Math.round(st.mtimeMs)}"`
  Object.assign(head, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Content-Length': st.size, ETag: tag, 'Cache-Control': 'no-cache' })
  if (req.headers['if-none-match'] === tag) { delete head['Content-Length']; return res.writeHead(304, head).end() }
  res.writeHead(200, head)
  if (req.method === 'HEAD') return res.end()
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res)
}

const ips = Object.values(os.networkInterfaces()).flat().filter((x) => x.family === 'IPv4' && !x.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(x.address)).map((x) => x.address)
if (lan) {
  const dir = path.join(root, 'certs'), key = path.join(dir, 'key.pem'), cert = path.join(dir, `cert-${ips.join('_')}.pem`)
  if (!fs.existsSync(cert)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '90', '-subj', '/CN=shuoshun.local', '-addext', `subjectAltName=${ips.map((i) => 'IP:' + i).join(',')},DNS:localhost`, '-addext', 'extendedKeyUsage=serverAuth'], { stdio: 'ignore' })
    fs.chmodSync(key, 0o600)
  }
  https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, handle).listen(port, () => console.log(ips.map((i) => `https://${i}:${port}/`).join('\n')))
} else http.createServer(handle).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/`))
