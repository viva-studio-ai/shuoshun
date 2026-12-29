import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// 识别库自带的 onnxruntime-web，要和它同一个版本，所以从它那里找
const hf = createRequire(fs.realpathSync(path.resolve('node_modules/@huggingface/transformers/package.json')))
const ortDir = path.dirname(hf.resolve('onnxruntime-web/wasm'))
/** 从包里的一个文件往上，找到这个包的根目录 */
const home = (file: string): string => (fs.existsSync(path.join(file, 'package.json')) ? file : home(path.dirname(file)))

/** 只带最小的那份运行文件（14 MB，压缩后约 4 MB），放在自己网站上，不去外面的 CDN 取 */
const ort = (): Plugin => ({
  name: 'ort-files',
  buildStart() {
    fs.mkdirSync('public/ort', { recursive: true })
    for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) fs.copyFileSync(path.join(ortDir, f), path.join('public/ort', f))
  },
})

/** 打包完，把每个文件的指纹写进后台缓存程序，断网时靠它。听写模型不算在内，识别库自己会存 */
const offline = (): Plugin => {
  let dist = ''
  return {
    name: 'offline',
    apply: 'build',
    configResolved(c) { dist = path.resolve(c.root, c.build.outDir) },
    closeBundle() {
      const files: Record<string, string> = {}
      for (const f of fs.readdirSync(dist, { recursive: true, withFileTypes: true })) {
        const p = path.relative(dist, path.join(f.parentPath, f.name)).split(path.sep).join('/')
        if (f.isFile() && !/^(models\/|(sw\.js|_headers)$)|(^|\/)\.|\.map$/.test(p)) files[p] = createHash('sha256').update(fs.readFileSync(path.join(dist, p))).digest('hex').slice(0, 12)
      }
      fs.writeFileSync(path.join(dist, 'sw.js'), fs.readFileSync('src/offline/sw.js', 'utf8').replace('/*FILES*/ {}', JSON.stringify(files)))
    },
  }
}

/** 打包进网页的别人的东西，授权原文都收进 dist/licenses.txt。哪个找不到原文，就不让打包 */
const used = new Set<string>([
  // 打包工具看不见的几样：运行文件是直接拷的，后两个早就揉在识别库里了，图标是事先挑出来存着的，字体是样式里引的
  home(ortDir), home(hf.resolve('@huggingface/jinja')), home(hf.resolve('@huggingface/tokenizers')), path.resolve('node_modules/@phosphor-icons/core'), path.resolve('node_modules/@fontsource-variable/atkinson-hyperlegible-next'),
])
const collect = (): Plugin => ({
  name: 'licenses-collect',
  generateBundle(_, bundle) {
    for (const f of Object.values(bundle)) for (const id of f.type === 'chunk' ? Object.keys(f.modules) : []) {
      const m = id.match(/^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)
      if (m) used.add(m[1])
    }
  },
})
const licenses = (): Plugin => ({
  name: 'licenses',
  apply: 'build',
  generateBundle() {
    const read = (f: string) => fs.readFileSync(f, 'utf8').trim(), all = new Map<string, string>()
    for (const dir of used) {
      const { name, version } = JSON.parse(read(path.join(dir, 'package.json'))), own = fs.readdirSync(dir).find((f) => /^licen[cs]e/i.test(f))
      const file = own ? path.join(dir, own) : name.startsWith('onnxruntime') ? 'licenses/onnxruntime.txt' : ''
      if (!file) throw new Error(`${name} 没带授权原文。去它的仓库找来，放进 licenses/，再在 vite.config.ts 里认一下`)
      all.set(`${name} ${version}`, read(file))
    }
    all.set('whisper-base.en, whisper-tiny.en (speech recognition models)', read('licenses/whisper.txt'))
    all.set('silero-vad (voice activity detection model)', read('licenses/silero-vad.txt'))
    all.set('Third-party notices shipped with ONNX Runtime', read('licenses/onnxruntime-notices.txt'))
    const head = '\uFEFF这个网页用到的别人的东西，和它们各自的授权原文。\nThird-party software and models used by this site, with the full text of each licence.'
    this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: [head, ...[...all].map(([k, v]) => `${'='.repeat(72)}\n${k}\n${'='.repeat(72)}\n\n${v}`)].join('\n\n\n') + '\n' })
  },
})

/** 跨源隔离：有了它听写能用多线程，快两三倍 */
const isolate = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }

export default defineConfig({
  base: './',
  plugins: [react(), ort(), collect(), licenses(), offline()],
  resolve: { alias: { 'onnxruntime-web/webgpu': path.join(ortDir, 'ort.wasm.min.mjs') } },
  worker: { format: 'es', plugins: () => [collect()] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { headers: isolate },
  preview: { headers: isolate },
  test: { include: ['tests/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0])
