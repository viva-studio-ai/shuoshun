// 逐词比对：原句的每个词，说到了没有、说成了什么。
import { sameKey, similarity, stem, words, type Word } from './text.ts'

export type Status =
  | 'ok'      // 说到了
  | 'unsure'  // 没听清：听写没对上，但录音里像是说了。不当错
  | 'moved'   // 说到了，但换了位置
  | 'form'    // 词对，词尾不对（少了 s、ed 之类）
  | 'swap'    // 说成了别的词
  | 'miss'    // 漏了

export interface RefWord {
  raw: string
  fn: boolean
  status: Status
  /** 说成了什么（form、swap、unsure 才有） */
  heard?: string
  /** 对应听写里的第几个词，漏掉的没有 */
  hyp?: number
}

export interface Extra {
  /** 插在原句第几个词后面，-1 是句首 */
  after: number
  raw: string
  fn: boolean
  /** extra 多说的；again 重说的；filler 嗯啊 */
  kind: 'extra' | 'again' | 'filler'
  hyp: number
}

export interface Alignment {
  ref: RefWord[]
  extras: Extra[]
  /** 说到了但换了位置的词有几个 */
  moved: number
}

const FILLER = new Set(['um', 'umm', 'uh', 'uhh', 'er', 'erm', 'hmm', 'mm', 'mmm', 'ah', 'eh', 'huh'])

interface Key { k: string; w: number }
const flat = (ws: Word[]): Key[] => ws.flatMap((x, w) => x.keys.map((k) => ({ k, w })))

type Op = 'eq' | 'form' | 'near' | 'sub' | 'del' | 'ins' | 'eq12' | 'eq21'

export function align(reference: string, heard: string): Alignment {
  const R = words(reference), H = words(heard)
  const r = flat(R), h = flat(H)
  const n = r.length, m = h.length
  const del = (i: number) => (R[r[i].w].fn ? 0.7 : 0.8)
  const ins = (j: number) => (FILLER.has(h[j].k) ? 0.2 : 0.75)
  const cost: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity))
  const back: Op[][] = Array.from({ length: n + 1 }, () => new Array(m + 1))
  cost[0][0] = 0
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const at = cost[i][j]
    if (at === Infinity) continue
    const go = (a: number, b: number, c: number, op: Op) => {
      if (at + c < cost[a][b] - 1e-9) { cost[a][b] = at + c; back[a][b] = op }
    }
    if (i < n && j < m) {
      const a = r[i].k, b = h[j].k
      if (sameKey(a, b)) go(i + 1, j + 1, 0, 'eq')
      else if (stem(a) === stem(b)) go(i + 1, j + 1, 0.45, 'form')
      else if (similarity(a, b) >= 0.6) go(i + 1, j + 1, 0.8, 'near')
      else go(i + 1, j + 1, R[r[i].w].fn && H[h[j].w].fn ? 1.0 : 1.25, 'sub')
    }
    // 一个词被听成两个（bookstore → book store），或者反过来
    if (i < n && j + 1 < m && r[i].k === h[j].k + h[j + 1].k) go(i + 1, j + 2, 0, 'eq12')
    if (i + 1 < n && j < m && r[i].k + r[i + 1].k === h[j].k) go(i + 2, j + 1, 0, 'eq21')
    if (i < n) go(i + 1, j, del(i), 'del')
    if (j < m) go(i, j + 1, ins(j), 'ins')
  }

  // 往回走，记下每个原句词块对上了什么
  const got: { op: Op; h?: number }[] = new Array(n)
  const extra: { after: number; h: number }[] = []
  for (let i = n, j = m; i > 0 || j > 0;) {
    const op = back[i][j]
    if (op === 'ins') { extra.push({ after: i - 1, h: j - 1 }); j-- }
    else if (op === 'del') { got[i - 1] = { op }; i-- }
    else if (op === 'eq12') { got[i - 1] = { op: 'eq', h: j - 2 }; i--; j -= 2 }
    else if (op === 'eq21') { got[i - 1] = { op: 'eq', h: j - 1 }; got[i - 2] = { op: 'eq', h: j - 1 }; i -= 2; j-- }
    else { got[i - 1] = { op, h: j - 1 }; i--; j-- }
  }
  extra.reverse()

  const ref: RefWord[] = R.map((x) => ({ raw: x.raw, fn: x.fn, status: 'miss' }))
  R.forEach((_, w) => {
    const mine = r.map((x, i) => ({ x, i })).filter(({ x }) => x.w === w).map(({ i }) => got[i])
    const hit = mine.filter((g) => g.h !== undefined)
    if (!hit.length) return
    const hw = h[hit[0].h!].w
    ref[w].hyp = hw
    if (mine.every((g) => g.op === 'eq')) { ref[w].status = 'ok'; return }
    const same = mine.some((g) => g.op === 'eq' || g.op === 'form')
    ref[w].status = same ? 'form' : 'swap'
    ref[w].heard = strip([...new Set(hit.map((g) => h[g.h!].w))].map((q) => H[q].raw).join(' '))
  })

  // 多出来的词，按整词收拢
  const extras: Extra[] = []
  for (const e of extra) {
    const w = h[e.h].w
    if (extras.some((x) => x.hyp === w)) continue
    if (ref.some((x) => x.hyp === w && x.status !== 'swap')) continue
    if (ref.some((x) => x.hyp === w)) continue
    extras.push({
      after: e.after < 0 ? -1 : r[e.after].w, raw: strip(H[w].raw), fn: H[w].fn, hyp: w,
      kind: H[w].keys.every((k) => FILLER.has(k)) ? 'filler' : 'extra',
    })
  }

  // 换了位置：这里漏、几步之内又多出同一个词
  let moved = 0
  ref.forEach((x, w) => {
    if (x.status !== 'miss' || x.fn) return
    const at = extras.findIndex((e) => e.kind === 'extra' && Math.abs(e.after - w) <= 4 && same(H[e.hyp], R[w]))
    if (at < 0) return
    x.status = 'moved'; x.hyp = extras[at].hyp; extras.splice(at, 1); moved++
  })
  // 两个词互相对调
  ref.forEach((x, i) => {
    if (x.status !== 'swap') return
    const j = ref.findIndex((y, k) => k > i && y.status === 'swap' && same(H[y.hyp!], R[i]) && same(H[x.hyp!], R[k]))
    if (j < 0) return
    x.status = ref[j].status = 'moved'
    x.heard = ref[j].heard = undefined
    moved++
  })

  // 重说：多出来的词，在旁边不远又整段出现过。可能重说好几遍，每遍长短也不一样
  const talk = H.map((_, i) => i).filter((i) => !H[i].keys.every((k) => FILLER.has(k)))
  const more = new Map(extras.filter((e) => e.kind === 'extra').map((e) => [e.hyp, e]))
  const at = (p: number): Word | undefined => H[talk[p]]
  const echo = (p: number, q: number, len: number) => {
    for (let k = 0; k < len; k++) { const x = at(p + k), y = at(q + k); if (!x || !y || !(alike(x, y) || alike(y, x))) return false }
    return true
  }
  talk.forEach((_, p) => {
    let len = 0
    while (len < 8 && more.has(talk[p + len])) len++
    for (; len > 0; len--) {
      // 单独一个词要紧挨着才算（the the door），不然 the 到处都有
      const far = len > 1 ? len + 14 : 1
      let hit = false
      for (let q = p - far; q <= p + far && !hit; q++) hit = Math.abs(q - p) >= len && echo(p, q, len)
      if (hit) { for (let k = 0; k < len; k++) more.get(talk[p + k])!.kind = 'again'; break }
    }
  })
  return { ref, extras, moved }
}

const strip = (s: string) => s.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '')
const same = (a: Word, b: Word) => a.keys.length === b.keys.length && a.keys.every((k, i) => sameKey(k, b.keys[i]))
/** 重说时常常只说了半个词，开头一样就算 */
const alike = (a: Word, b: Word) => same(a, b) || (a.keys[0].length >= 2 && b.keys[0].startsWith(a.keys[0]))

/** 拿原句反过来问模型，每个词像不像说了 */
export interface Clue {
  /** 「最像的写法」和「原句写法」差多少，越小越像 */
  gap: number
  /** 把声音拿掉再问，差多少。没声音也很小，说明是顺着上文猜的 */
  mute: number
  /** 有声音比没声音，模型多信了多少（对数）。负的是反而更不信了 */
  gain: number
}

/** 差这么多以内，当说对了；再大一点，标「没听清」，也不扣分。怎么定的见 docs/accuracy.md */
export const GAP_OK = 3
export const GAP_UNSURE = 6
/** 有声音比没声音像这么多，才算真听见了 */
const HEARD = 2
/** 平均每个词多信了这么多，才算说的就是这一句 */
const SAME = 0.3

/** 听写没对上的词，再看一遍「反过来问」的结果，把冤枉了的放过 */
export function rescue(a: Alignment, clues: Clue[]): Alignment {
  // 先看整句。说的要是另一句话，模型也会顺着原句往下猜，一个词一个词地看，看不出来
  if (clues.reduce((sum, c) => sum + c.gain, 0) < SAME * clues.length) return a
  const g = a.ref.map((_, i) => clues[i]?.gap ?? Infinity)
  const lost = (i: number) => a.ref[i]?.status === 'miss' || a.ref[i]?.status === 'swap'
  const heard = (i: number) => lost(i) && g[i] <= GAP_OK && clues[i].mute - g[i] >= HEARD
  // 剩下的连着几个都没对上，要么都说了，要么都没说，所以看其中差得最多的那个。
  // 单看每个词会上当：模型顺着上文也猜得到 ask 后面是 for the，录音里根本没有。
  for (let i = 0; i < g.length;) {
    let j = i
    while (lost(j) && !heard(j)) j++
    if (j > i) g.fill(Math.max(...g.slice(i, j)), i, j)
    i = Math.max(j, i + 1)
  }
  const ref = a.ref.map((x, i): RefWord => {
    if (x.status === 'ok' || x.status === 'moved' || g[i] > GAP_UNSURE) return x
    return g[i] <= GAP_OK ? { ...x, status: 'ok', heard: undefined } : { ...x, status: 'unsure' }
  })
  // 挨着这些词的「多说」，多半是同一处没听清，一起去掉
  const saved = (i: number) => i >= 0 && i < ref.length && ref[i].status !== a.ref[i].status
  const extras = a.extras.filter((e) => e.kind !== 'extra' || !(saved(e.after) || saved(e.after + 1)))
  return { ref, extras, moved: a.moved }
}
