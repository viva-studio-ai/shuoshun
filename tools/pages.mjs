// 把打包好的 dist/ 存成本机 gh-pages 分支上的一次提交，GitHub Pages 就从这个分支出网页。
// 用法：npm run pages。只动本机这个分支，不推送，也不碰你手上的文件。要上网时自己推：git push origin gh-pages
// 听写模型不放进去（网页会自己去魔搭或 Hugging Face 取），_headers 是给别家网站用的，也不放。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dist = path.join(root, 'dist')
const BRANCH = 'refs/heads/gh-pages', SKIP = /^(models\/|_headers$)/
const MB = 2 ** 20, ONE = 50 * MB, ALL = 1024 * MB // 单个超过 50 MiB，GitHub 会警告，超过 100 就不收；整个网站不能超过 1 GB

const quit = (why) => { console.error(why); process.exit(1) }
for (const f of ['index.html', 'sw.js', '.nojekyll']) if (!fs.existsSync(path.join(dist, f))) quit(`dist/ 里没有 ${f}，先跑 npm run build`)
const files = fs.readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => path.join(f.parentPath, f.name)).map((p) => ({ name: path.relative(dist, p).split(path.sep).join('/'), size: fs.statSync(p).size }))
  .filter((f) => !SKIP.test(f.name) && !f.name.endsWith('.DS_Store')).sort((a, b) => b.size - a.size)
const total = files.reduce((s, f) => s + f.size, 0)
if (files[0].size > ONE || total > ALL) quit(`太大了：一共 ${(total / MB).toFixed(1)} MiB，最大的 ${files[0].name} 有 ${(files[0].size / MB).toFixed(1)} MiB`)

const git = (args, o = {}) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'], ...o }).trim()
const ask = (args) => { try { return git(args, { stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return '' } }
if (ask(['symbolic-ref', '-q', 'HEAD']) === BRANCH) quit('你现在就在 gh-pages 分支上，先切回放代码的分支')

// 用一份临时的暂存区，你自己暂存的东西不受影响
const index = path.resolve(root, git(['rev-parse', '--git-path', 'gh-pages.index'])), env = { ...process.env, GIT_INDEX_FILE: index }
fs.rmSync(index, { force: true })
let tree
try {
  git(['--work-tree', dist, 'update-index', '--add', '-z', '--stdin'], { cwd: dist, env, input: files.map((f) => f.name + '\0').join('') })
  tree = git(['write-tree'], { env })
} finally { fs.rmSync(index, { force: true }) }

const old = ask(['rev-parse', '-q', '--verify', BRANCH]) || ask(['rev-parse', '-q', '--verify', 'refs/remotes/origin/gh-pages'])
if (old && git(['rev-parse', `${old}^{tree}`]) === tree) {
  git(['update-ref', BRANCH, old])
  console.log('gh-pages 已经是这一份，没有变化')
} else {
  // 没设过 git 署名也能存，用一个中性的
  const me = ask(['config', 'user.name']) && ask(['config', 'user.email']) ? [] : ['-c', 'user.name=说顺', '-c', 'user.email=dev@example.invalid']
  git(['update-ref', BRANCH, git([...me, 'commit-tree', tree, ...(old ? ['-p', old] : []), '-m', '更新网页'])])
  console.log(`gh-pages 分支放好了：${files.length} 个文件，一共 ${(total / MB).toFixed(1)} MiB，最大的是 ${files[0].name}，${(files[0].size / MB).toFixed(1)} MiB`)
  console.log('还没推送。要上网时跑：git push origin gh-pages')
}
