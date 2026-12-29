// 从 Phosphor Icons（MIT）里挑出用到的图标，打成一个小文件 src/ui/icons.json
// 题目里换了图标名、界面要新图标时，跑一遍：node tools/icons.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'node_modules/@phosphor-icons/core/assets')
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'content', f), 'utf8'))
const pictures = new Set([
  ...read('repeat.json').flatMap((s) => [s.icon, ...s.items.map((x) => x.icon)]),
  ...read('interview.json').map((s) => s.icon),
  'user-sound', 'microphone', 'ear',
])
// 按钮上的图标用粗线条的
const controls = ['play', 'stop', 'arrow-right', 'arrow-left', 'arrow-counter-clockwise', 'x', 'check', 'gear-six', 'clock-counter-clockwise', 'copy', 'trash', 'caret-right', 'caret-down', 'speaker-high', 'microphone', 'pause', 'download-simple', 'warning-circle', 'text-aa', 'person-simple-run', 'github-logo']
const inner = (weight, name) => {
  const f = path.join(dir, weight, weight === 'regular' ? `${name}.svg` : `${name}-${weight}.svg`)
  return fs.readFileSync(f, 'utf8').replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
}
const out = {}
for (const n of [...pictures].sort()) out[n] = inner('duotone', n)
for (const n of controls) out['b:' + n] = inner('bold', n)
fs.writeFileSync(path.join(root, 'src/ui/icons.json'), JSON.stringify(out, null, 0) + '\n')
console.log(Object.keys(out).length, '个图标')
