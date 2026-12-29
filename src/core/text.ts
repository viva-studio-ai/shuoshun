// 把一句话切成词。每个词留着原样（给人看），另外配一个或两个「比对用」的写法。
// 比如 don't 和 do not 算一样，ten 和 10 算一样，their 和 there 听起来一样也算一样。

export interface Word {
  /** 给人看的写法，带标点 */
  raw: string
  /** 比对用的写法，缩写会拆成两个 */
  keys: string[]
  /** 虚词（the、of、is 这类） */
  fn: boolean
}

const CONTRACTIONS: Record<string, string[]> = {
  "can't": ['can', 'not'], cannot: ['can', 'not'], "won't": ['will', 'not'], "shan't": ['shall', 'not'],
  "let's": ['let', 'us'], gonna: ['going', 'to'], wanna: ['want', 'to'],
  // 这两对听起来一样，听写模型会混着写
  its: ['it', "'s"], your: ['you', 'are'],
}
const TAILS: [string, string][] = [["n't", 'not'], ["'re", 'are'], ["'ve", 'have'], ["'ll", 'will'], ["'m", 'am'], ["'d", "'d"]]
/** 后面跟 's 时等于 is 或 has 的词；别的词（the owner's）当所有格 */
const IS_AFTER = new Set('it he she that this there here what who where when how everything something nothing everyone someone nobody'.split(' '))

const NUMBERS: Record<string, string> = Object.fromEntries(
  ('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'
    .split(' ').map((w, i) => [w, String(i)] as [string, string]))
    .concat([['thirty', '30'], ['forty', '40'], ['fifty', '50'], ['sixty', '60'], ['seventy', '70'], ['eighty', '80'], ['ninety', '90'], ['hundred', '100'], ['thousand', '1000'], ['million', '1000000']]),
)
const ORDINALS = 'zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth'.split(' ')
const TENTHS: Record<number, string> = { 30: 'thirtieth', 40: 'fortieth', 50: 'fiftieth', 60: 'sixtieth', 70: 'seventieth', 80: 'eightieth', 90: 'ninetieth', 100: 'hundredth', 1000: 'thousandth' }

/** 听起来一样、只是拼写不同的词，听写模型会乱选，不能算说错 */
const SOUND_ALIKE = [
  'to too', 'for fore', 'there their', 'here hear', 'write right', 'no know', 'new knew', 'sun son', 'hour our', 'by buy bye',
  'week weak', 'piece peace', 'wait weight', 'meet meat', 'see sea', 'weather whether', 'road rode', 'whole hole', 'flour flower', 'which witch',
  'stairs stares', 'break brake', 'mail male', 'so sew', 'be bee', 'in inn', 'red read', 'tied tide', 'scene seen', 'low lo', 'way weigh',
  'wood would', 'bean been', 'board bored', 'great grate', 'plane plain', 'pair pear', 'eye i', 'ok okay', 'color colour', 'gray grey', 'center centre',
  'theater theatre', 'favorite favourite', 'neighbor neighbour', 'neighbors neighbours', 'program programme', 'mr mister',
]
const SAME = new Map<string, string>()
for (const g of SOUND_ALIKE) { const w = g.split(' '); for (const x of w) SAME.set(x, w[0]) }
SAME.set('won', '1'); SAME.set('ate', '8'); SAME.set('2', 'to'); SAME.set('4', 'for')
/** 比对用的写法 → 它是不是数 */
const DIGITS: Record<string, string> = Object.fromEntries(Object.values(NUMBERS).map((n) => [SAME.get(n) ?? n, n]))

const FUNCTION_WORDS = new Set((`a an the and or but if because so that this these those of to in on at by for from with without about into over under
 between through during before after near behind beside beyond along across around against onto above below outside inside past until every all some any no not is are was were be been being am do does did have has had will would can could may
 might must should shall i you he she it we they me him her us them my your his its our their there here who which what when where why how as than too very
 just also only more most then up down out off again once both each few many much such own same 's 'd`).split(/\s+/))

export const isFunctionWord = (key: string) => FUNCTION_WORDS.has(key)

const canon = (w: string) => { const n = NUMBERS[w] ?? w; return SAME.get(n) ?? n }

/** 's 可能是 is 也可能是 has，'d 可能是 would 也可能是 had。单看写法分不出来，对上哪个都算对 */
const EITHER: Record<string, string[]> = { "'s": ['is', 'has'], "'d": [canon('would'), 'had'] }
export const sameKey = (a: string, b: string) => a === b || !!EITHER[a]?.includes(b) || !!EITHER[b]?.includes(a)

/** 一个数念出来是哪几个词：21 → 20、1，150 → 1、100、50 */
const spoken = (n: number): number[] => {
  for (const unit of [1e6, 1000, 100]) if (n >= unit) return [...spoken(Math.floor(n / unit)), unit, ...(n % unit ? spoken(n % unit) : [])]
  return n > 20 && n % 10 ? [n - (n % 10), n % 10] : [n]
}
/** 听写模型爱把数字写成 21、3:30、$5、50%、2nd，拆成念的样子再比 */
function number(raw: string): string[] | undefined {
  const m = raw.toLowerCase().match(/^[^\da-z$£€]*([$£€]?)(\d{1,3}(?:,\d{3})+|\d{1,9})(?::(\d\d)|\.(\d+))?(st|nd|rd|th|%|am|pm|a\.m|p\.m)?[^\da-z]*$/)
  if (!m) return
  const [, money, whole, minute, tenth, tail] = m, n = Number(whole.replace(/,/g, ''))
  const year = !money && !tail && !minute && !tenth && whole.length === 4 && n % 1000 >= 10 && n >= 1100 && n < 2100
  const all: (number | string)[] = year ? [...spoken(Math.floor(n / 100)), ...(n % 100 ? spoken(n % 100) : [100])] : spoken(n)
  if (minute && minute !== '00') all.push(...(minute < '10' ? ['oh'] : []), ...spoken(Number(minute)))
  if (tenth) all.push('point', ...[...tenth].map(Number))
  if (/^(st|nd|rd|th)$/.test(tail ?? '')) { const last = all.pop() as number; all.push(ORDINALS[last] ?? TENTHS[last] ?? String(last)) }
  if (tail === '%') all.push('percent')
  if (/^[ap]/.test(tail ?? '')) all.push(tail!.replace('.', ''))
  if (money) all.push({ $: 'dollar', '£': 'pound', '€': 'euro' }[money]! + (n === 1 ? '' : 's'))
  return all.map((x) => canon(String(x)))
}

function keysOf(w: string): string[] {
  if (CONTRACTIONS[w]) return CONTRACTIONS[w].map(canon)
  for (const [tail, full] of TAILS) if (w.endsWith(tail) && w.length > tail.length) return [canon(w.slice(0, -tail.length)), canon(full)]
  if (w.endsWith("'s")) {
    const stem = w.slice(0, -2)
    return IS_AFTER.has(stem) ? [canon(stem), "'s"] : [canon(stem + 's')]
  }
  const plain = w.replace(/'/g, '')
  return plain ? [canon(plain)] : []
}

/** 切词。连字符两边算两个词（clean-up → clean、up）。 */
export function words(text: string): Word[] {
  const out: Word[] = []
  const clean = text.replace(/[’‘`]/g, "'").replace(/\[[^\]]*\]|\([^)]*\)|<[^>]*>|♪/g, ' ')
  for (const raw of clean.split(/\s+/)) {
    if (!raw) continue
    const parts = raw.split(/(?<=[-–—/])/).filter(Boolean)
    for (const p of parts) {
      const bare = p.toLowerCase().replace(/[^a-z0-9']/g, '').replace(/^'+|'+$/g, '')
      const keys = number(p) ?? keysOf(bare)
      if (keys.length) out.push({ raw: p, keys, fn: isFunctionWord(bare) || (keys.length > 1 && keys.every(isFunctionWord)) })
      else if (out.length && /[^\s]/.test(p)) out[out.length - 1].raw += p
    }
  }
  // a hundred 和 one hundred 一样；one hundred and five 里的 and 可说可不说，并到前一个词里
  const big = (w?: Word) => !!w && /^10{2,6}$/.test(w.keys.at(-1)!)
  return out.filter((w, i) => {
    if (w.keys[0] === 'a' && /^10{2,6}$/.test(out[i + 1]?.keys[0] ?? '')) w.keys = ['1']
    if (w.keys[0] !== 'and' || !big(out[i - 1]) || !/^\d+$/.test(DIGITS[out[i + 1]?.keys[0]] ?? '')) return true
    out[i - 1].raw += ' ' + w.raw
    return false
  })
}

/** 一句话切成几截以后，每一截里有哪几个词。接起来和 words(整句) 一个不多、一个不少 */
export function wordsIn(bits: string[]): Word[][] {
  const all = words(bits.join(''))
  let n = 0
  return bits.map((bit) => {
    const mine = words(bit)
    if (mine[0]?.keys[0] === 'and' && all[n]?.keys[0] !== 'and') return [] // 数里的 and，已经并进前一个词了
    n += mine.length
    return mine
  })
}

/** 去掉词尾变化，用来认出「说对了词，但少了 s 或 ed」 */
export function stem(w: string): string {
  const irregular: Record<string, string> = { leaves: 'leaf', shelves: 'shelf', children: 'child', people: 'person', feet: 'foot', saw: 'see', seen: 'see', found: 'find', kept: 'keep', went: 'go', gone: 'go', said: 'say', told: 'tell', took: 'take', taken: 'take', left: 'leave', broken: 'break', broke: 'break', meant: 'mean', felt: 'feel', wrote: 'write', written: 'write' }
  if (irregular[w]) return irregular[w].replace(/e$/, '')
  const rules: [string, string][] = [['ies', 'y'], ['ied', 'y'], ['sses', 'ss'], ['shes', 'sh'], ['ches', 'ch'], ['xes', 'x'], ['ing', ''], ['ed', ''], ['es', 'e'], ['s', ''], ['ly', '']]
  for (const [tail, to] of rules) {
    if (w.endsWith(tail) && w.length - tail.length + to.length >= 3 && !(tail === 's' && w.endsWith('ss'))) {
      let b = w.slice(0, -tail.length) + to
      if ((tail === 'ing' || tail === 'ed') && /([bdgklmnprt])\1$/.test(b)) b = b.slice(0, -1)
      return b.replace(/e$/, '')
    }
  }
  return w.replace(/e$/, '')
}

/** 两个词写出来有多像，0–1 */
export function similarity(a: string, b: string): number {
  if (a === b) return 1
  const n = a.length, m = b.length
  let prev = Array.from({ length: m + 1 }, (_, j) => j)
  for (let i = 1; i <= n; i++) {
    const row = [i]
    for (let j = 1; j <= m; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = row
  }
  return 1 - prev[m] / Math.max(n, m, 1)
}
