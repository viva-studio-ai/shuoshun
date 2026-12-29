// 后台缓存程序（service worker），做两件事：
//   1. 网页和配音存一份在本机，断网也能练。听写模型由识别库自己存，不归这里管。
//   2. 有的网站（比如 GitHub Pages）不让设响应头，由它补上「跨源隔离」，听写才能用多线程。
// FILES 在打包时写进来：每个文件的路径和指纹。指纹没变的不会重下。
const FILES = {"icon-180.png":"d5ff19485752","icon-512.png":"fa0d7c11cb6f","icon.svg":"e568417f6cef","index.html":"3e2dc563a5e8","licenses.txt":"237b3a3afc2f","manifest.webmanifest":"6a65836d7a6d","assets/atkinson-hyperlegible-next-extra-wght-normal-B7--D2re.woff2":"2a64a0534b51","assets/atkinson-hyperlegible-next-latin-ext-wght-normal-CEqc2yT1.woff2":"1737c04f5f04","assets/atkinson-hyperlegible-next-latin-wght-normal-C_xdwKcO.woff2":"0a86f2809c02","assets/index-B8kOaycT.css":"68e8eca6ffe7","assets/index-nchAe3QK.js":"1a35635df1cc","assets/worker-BXzHNTV8.js":"736c61d261f8","audio/index.json":"f70bdaaebb60","ort/ort-wasm-simd-threaded.mjs":"c57ca5632887","ort/ort-wasm-simd-threaded.wasm":"06ba057753da","audio/interview/campus-guide/1.mp3":"59e93e25e71e","audio/interview/campus-guide/2.mp3":"8b17f0d69dcb","audio/interview/campus-guide/3.mp3":"9756f9cf532e","audio/interview/campus-guide/4.mp3":"1866d160f3cb","audio/interview/campus-guide/scene.mp3":"1442c12c328e","audio/interview/games/1.mp3":"f8256df6c9ff","audio/interview/games/2.mp3":"622e59be6973","audio/interview/games/3.mp3":"435a02876ab6","audio/interview/games/4.mp3":"6a3f24922218","audio/interview/games/scene.mp3":"36b2de37f0c7","audio/interview/helping/1.mp3":"c4fab634ca3c","audio/interview/helping/2.mp3":"891f8794ad03","audio/interview/helping/3.mp3":"6a7443d29d5f","audio/interview/helping/4.mp3":"b113ff1d18a9","audio/interview/helping/scene.mp3":"eaf08afb0b4c","audio/interview/kitchen/1.mp3":"b1144fd5cc75","audio/interview/kitchen/2.mp3":"7045cec37171","audio/interview/kitchen/3.mp3":"c4a943f90d75","audio/interview/kitchen/4.mp3":"0c61ff18d2da","audio/interview/kitchen/scene.mp3":"ec039973adf3","audio/interview/learning/1.mp3":"99507af66ae3","audio/interview/learning/2.mp3":"a3188ace1fa3","audio/interview/learning/3.mp3":"d5c00c6ec922","audio/interview/learning/4.mp3":"cd22740b4362","audio/interview/learning/scene.mp3":"d612aeca1fb7","audio/interview/museum/1.mp3":"25828b2b887f","audio/interview/museum/2.mp3":"622ae9dee6ba","audio/interview/museum/3.mp3":"f96b17c2d526","audio/interview/museum/4.mp3":"6322204b2ee3","audio/interview/museum/scene.mp3":"70087b0a878b","audio/interview/neighbors/1.mp3":"e0c39e440312","audio/interview/neighbors/2.mp3":"831b3be47237","audio/interview/neighbors/3.mp3":"09e6bbeeb0f5","audio/interview/neighbors/4.mp3":"6121ed6b079c","audio/interview/neighbors/scene.mp3":"f1ac906b8328","audio/interview/repair/1.mp3":"9b929411504e","audio/interview/repair/2.mp3":"a352ac3b1e8e","audio/interview/repair/3.mp3":"42cddb1310bc","audio/interview/repair/4.mp3":"3b894b526caf","audio/interview/repair/scene.mp3":"6ad59a5156f1","audio/interview/scholarship/1.mp3":"836263bfbd1b","audio/interview/scholarship/2.mp3":"030a4c878965","audio/interview/scholarship/3.mp3":"c0b045e96851","audio/interview/scholarship/4.mp3":"227173f575ae","audio/interview/scholarship/scene.mp3":"edccf3e038d8","audio/interview/sleep/1.mp3":"2f53228e951e","audio/interview/sleep/2.mp3":"d259409adbad","audio/interview/sleep/3.mp3":"349459785e78","audio/interview/sleep/4.mp3":"623a20ca8a9a","audio/interview/sleep/scene.mp3":"ce3daa0fc509","audio/interview/sound/1.mp3":"ed063dd27c60","audio/interview/sound/2.mp3":"bebcb70e1a8f","audio/interview/sound/3.mp3":"d71b38936477","audio/interview/sound/4.mp3":"df4ccd27eb85","audio/interview/sound/scene.mp3":"3c2b1f74a109","audio/interview/weather/1.mp3":"056e4356a345","audio/interview/weather/2.mp3":"16f5cd7493b0","audio/interview/weather/3.mp3":"38707f596b33","audio/interview/weather/4.mp3":"5900342f8f64","audio/interview/weather/scene.mp3":"b419f4f2e1aa","audio/repeat/backstage/1.mp3":"a05251972367","audio/repeat/backstage/2.mp3":"b90ed3117fec","audio/repeat/backstage/3.mp3":"27da9b6f260c","audio/repeat/backstage/4.mp3":"d0e7c96c1b98","audio/repeat/backstage/5.mp3":"3ec5305fbc58","audio/repeat/backstage/6.mp3":"fc80c42abf57","audio/repeat/backstage/7.mp3":"ca2ebaff6078","audio/repeat/backstage/scene.mp3":"2436a65ba1dd","audio/repeat/cafe/1.mp3":"017c665c4411","audio/repeat/cafe/2.mp3":"b376f85c26a6","audio/repeat/cafe/3.mp3":"a4add4f46c34","audio/repeat/cafe/4.mp3":"d4ecf0e5e26a","audio/repeat/cafe/5.mp3":"1f5ebb43a5d7","audio/repeat/cafe/6.mp3":"cd3886d61825","audio/repeat/cafe/7.mp3":"8f38271fcd33","audio/repeat/cafe/scene.mp3":"36733cc2efbc","audio/repeat/garden/1.mp3":"88fa863247ef","audio/repeat/garden/2.mp3":"d54724923d69","audio/repeat/garden/3.mp3":"a7bf6dbe75c2","audio/repeat/garden/4.mp3":"dd3d0866712f","audio/repeat/garden/5.mp3":"e1e6f34bfd59","audio/repeat/garden/6.mp3":"2834380305a7","audio/repeat/garden/7.mp3":"e68585f5fc19","audio/repeat/garden/scene.mp3":"184cf58c51a8","audio/repeat/hotel/1.mp3":"2785d74766b7","audio/repeat/hotel/2.mp3":"17ba71cc4f60","audio/repeat/hotel/3.mp3":"44abe147d3b0","audio/repeat/hotel/4.mp3":"2e9089be1716","audio/repeat/hotel/5.mp3":"f875d043669c","audio/repeat/hotel/6.mp3":"9f54f74bea0b","audio/repeat/hotel/7.mp3":"cf5b5ce3f3e3","audio/repeat/hotel/scene.mp3":"01057c8cce3b","audio/repeat/lab/1.mp3":"7c0e7528f873","audio/repeat/lab/2.mp3":"d91353453875","audio/repeat/lab/3.mp3":"c6532b0b5d42","audio/repeat/lab/4.mp3":"a303a09208ab","audio/repeat/lab/5.mp3":"c3b9e9c6a0f6","audio/repeat/lab/6.mp3":"9a716747fdc8","audio/repeat/lab/7.mp3":"a1e4950ca082","audio/repeat/lab/scene.mp3":"b87d25e6586c","audio/repeat/move-in/1.mp3":"2c439bbf789b","audio/repeat/move-in/2.mp3":"ee547b3e45f8","audio/repeat/move-in/3.mp3":"cf803703600e","audio/repeat/move-in/4.mp3":"28c0153472f5","audio/repeat/move-in/5.mp3":"6dd14deaf517","audio/repeat/move-in/6.mp3":"a893bcfb44dc","audio/repeat/move-in/7.mp3":"7fa5111ce3eb","audio/repeat/move-in/scene.mp3":"be42a5175ad2","audio/repeat/museum/1.mp3":"696915913354","audio/repeat/museum/2.mp3":"a46c75582cc9","audio/repeat/museum/3.mp3":"b20c429f6ccc","audio/repeat/museum/4.mp3":"ee5b323e2ecc","audio/repeat/museum/5.mp3":"37cb0fa04f7a","audio/repeat/museum/6.mp3":"b1ff02357a74","audio/repeat/museum/7.mp3":"53f5cf26fddb","audio/repeat/museum/scene.mp3":"328019b51857","audio/repeat/pottery/1.mp3":"0369a18c80ee","audio/repeat/pottery/2.mp3":"1f66af73e597","audio/repeat/pottery/3.mp3":"9f9ce0b3bfd0","audio/repeat/pottery/4.mp3":"8231ba4d73bf","audio/repeat/pottery/5.mp3":"ec1f5ccd3689","audio/repeat/pottery/6.mp3":"f91cee2ce9dc","audio/repeat/pottery/7.mp3":"4bbbf61c14c9","audio/repeat/pottery/scene.mp3":"5f615e6f1d8f","audio/repeat/radio/1.mp3":"623fccb9be68","audio/repeat/radio/2.mp3":"fff3da6795ff","audio/repeat/radio/3.mp3":"d918b6d32f0a","audio/repeat/radio/4.mp3":"dab68f70f58e","audio/repeat/radio/5.mp3":"a8a9a2d22224","audio/repeat/radio/6.mp3":"2ae6a2cf2fa7","audio/repeat/radio/7.mp3":"6979a7bee61d","audio/repeat/radio/scene.mp3":"16b37213c8ab","audio/repeat/repair/1.mp3":"3b6ee6fed13f","audio/repeat/repair/2.mp3":"d740467f2a3d","audio/repeat/repair/3.mp3":"d0a0b78c5a2d","audio/repeat/repair/4.mp3":"a1a8ce38255c","audio/repeat/repair/5.mp3":"e7e7793a441e","audio/repeat/repair/6.mp3":"d2f711516a17","audio/repeat/repair/7.mp3":"e20a47634d4b","audio/repeat/repair/scene.mp3":"837d830c46e9","audio/repeat/river/1.mp3":"9dcc124dd65d","audio/repeat/river/2.mp3":"9b79f26e50c3","audio/repeat/river/3.mp3":"435307928b14","audio/repeat/river/4.mp3":"9af1d913f5ca","audio/repeat/river/5.mp3":"b97dc3d84f26","audio/repeat/river/6.mp3":"bf5e602a92b7","audio/repeat/river/7.mp3":"90fab0061dcb","audio/repeat/river/scene.mp3":"07dbb032249c","audio/repeat/stars/1.mp3":"dfd5bb61eea6","audio/repeat/stars/2.mp3":"5d852537f7be","audio/repeat/stars/3.mp3":"930b32b1c73a","audio/repeat/stars/4.mp3":"662b66b266ef","audio/repeat/stars/5.mp3":"faf1f6ab128a","audio/repeat/stars/6.mp3":"d3068a3332a7","audio/repeat/stars/7.mp3":"5f1e0c8bd01f","audio/repeat/stars/scene.mp3":"84b08b52491b"}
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
