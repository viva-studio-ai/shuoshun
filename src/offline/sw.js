// 后台缓存程序（service worker），做两件事：
//   1. 网页和配音存一份在本机，断网也能练。听写模型由识别库自己存，不归这里管。
//   2. 有的网站（比如 GitHub Pages）不让设响应头，由它补上「跨源隔离」，听写才能用多线程。
// FILES 在打包时写进来：每个文件的路径和指纹。指纹没变的不会重下。
const FILES = /*FILES*/ {}
const CACHE = 'shuoshun'
const ISOLATE = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }
const home = new URL('./', self.location.href)
const key = (path) => new URL(`${path}?v=${FILES[path]}`, home).href

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('message', (e) => { if (e.data === 'keep') e.waitUntil(keep()) })
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || !u.href.startsWith(home.href)) return
  const path = decodeURI(u.pathname.slice(home.pathname.length)) || 'index.html'
  if (path.startsWith('models/')) return
  e.respondWith(answer(e.request, path).then(isolate))
})

async function answer(request, path) {
  const cache = await caches.open(CACHE), page = path === 'index.html', kept = FILES[path] && (await cache.match(key(path)))
  // 这一版的还没存，就找旧版的，挑最后存的那份：刚换了新版、还没存完就断网，靠它
  const old = kept || (await cache.matchAll(new URL(path, home), { ignoreSearch: true })).at(-1)
  // 指纹对得上，或者是旧网页来要旧版才有的文件，不用再问网站
  if (old && !page && (kept || !FILES[path])) return old
  // 网页本身先看有没有新的，网上拿不到再用存的
  const net = fetch(request).then((r) => (old && !real(r, path) ? old : r), (x) => { if (old) return old; throw x })
  return page && old ? Promise.race([net, new Promise((ok) => setTimeout(ok, 3000, old))]) : net // 信号差，等三秒就不等了
}
/** 是不是要的那个文件。有的网站找不到文件不说 404，拿首页顶替 */
const real = (r, path) => r.ok && (path === 'index.html' || !/html/.test(r.headers.get('content-type') ?? ''))

function isolate(r) {
  if (r.type === 'opaque' || r.type === 'opaqueredirect' || r.type === 'error') return r
  const headers = new Headers(r.headers)
  for (const [k, v] of Object.entries(ISOLATE)) headers.set(k, v)
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers })
}

/**
 * 把还没存的都存下来，再清掉旧的。断在半路、空间满了都不要紧：
 *   - 网页本身（index.html）最后存。没存全的时候断网，打开的还是上一版，上一版的文件都在。
 *   - 还有网页开着的那几版，文件都留着，它还会来要。连发几版也一样。上一版总是留着，防着有网页正开到一半。
 */
let busy
function keep() {
  return (busy ??= (async () => {
    const cache = await caches.open(CACHE), have = new Set((await cache.keys()).map((r) => r.url))
    const left = Object.keys(FILES).filter((f) => f !== 'index.html' && !have.has(key(f)))
    if (left.length || !have.has(key('index.html'))) await tell('busy')
    const put = async (f) => {
      const r = await fetch(new URL(f, home), { cache: 'no-cache' })
      if (!real(r, f)) throw new Error(`${r.status} ${f}`)
      // 存到一半网站又换了新版，拿到的首页就不是这一版的了，它要的文件这里没有
      if (f === 'index.html' && (await r.clone().text()).match(/assets\/[^"'?]+/g)?.some((a) => !FILES[a])) throw new Error('网站刚换了新版')
      await cache.put(key(f), r)
    }
    try {
      await Promise.all([0, 1, 2, 3].map(async () => { for (let f; (f = left.pop());) await put(f) }))
      if (!have.has(key('index.html'))) await put('index.html')
      const now = Object.keys(FILES).map(key), list = new URL('versions.json', home).href
      const past = ((await (await cache.match(list))?.json()) ?? []).filter((v) => v.join() !== now.join())
      // 每个开着的网页都占着一把锁，锁的名字是它那版主程序的网址（见 offline.ts）
      const open = (await navigator.locks?.query())?.held.map((l) => l.name) ?? []
      const old = past.filter((v, i) => i === 0 || v.some((u) => open.includes(u.split('?')[0])))
      await cache.put(list, new Response(JSON.stringify([now, ...old])))
      const want = new Set([...now, ...old.flat(), list])
      for (const url of have) if (!want.has(url)) await cache.delete(url)
      await tell('yes')
    } catch (x) {
      console.warn('有文件没存下来，下次打开再接着存：', x)
      await tell('no')
    }
  })().finally(() => { busy = undefined }))
}
async function tell(m) { for (const c of await self.clients.matchAll()) c.postMessage(m) }
