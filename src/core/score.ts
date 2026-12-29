// 复述一句，按 ETS 公开的评分说明估一个 0–5 分。
// 说明原文：https://www.ets.org/content/dam/ets-org/pdfs/toefl/speaking-rubrics.pdf
// 只看得出「词对不对、全不全」，看不出发音好不好听，所以叫估分。
import type { Alignment, Status } from './align.ts'

export interface RepeatScore {
  score: 0 | 1 | 2 | 3 | 4 | 5
  /** 为什么是这个分，一条一句 */
  why: string[]
}

export function scoreRepeat(a: Alignment): RepeatScore {
  const { ref } = a
  const n = ref.length
  const count = (f: (x: (typeof ref)[number]) => boolean) => ref.filter(f).length
  const said = (s: Status) => s !== 'miss' && s !== 'swap'
  const content = count((x) => !x.fn)
  const contentSaid = count((x) => !x.fn && said(x.status))
  const matched = count((x) => said(x.status))
  const missFn = count((x) => x.fn && x.status === 'miss')
  const missCt = count((x) => !x.fn && x.status === 'miss')
  const swapFn = count((x) => x.fn && x.status === 'swap')
  const swapCt = count((x) => !x.fn && x.status === 'swap')
  const form = count((x) => x.status === 'form')
  const unsure = count((x) => x.status === 'unsure')
  const extra = a.extras.filter((e) => e.kind === 'extra')
  const extraCt = extra.filter((e) => !e.fn).length
  const again = a.extras.filter((e) => e.kind === 'again').length

  const why: string[] = []
  if (missCt) why.push(`漏了 ${missCt} 个实词`)
  if (missFn) why.push(`漏了 ${missFn} 个小词（the、of 这类）`)
  if (swapCt) why.push(`${swapCt} 个实词说成了别的`)
  if (swapFn) why.push(`${swapFn} 个小词说成了别的`)
  if (form) why.push(`${form} 处词尾不对（少了或多了 s、ed 之类）`)
  if (extra.length) why.push(`多说了 ${extra.length} 个词`)
  if (again) why.push('中间重说过')
  if (a.moved) why.push(`${a.moved} 处词的位置换了`)

  const end = (score: RepeatScore['score'], lead: string): RepeatScore => ({ score, why: [lead, ...why, ...(unsure ? [`${unsure} 个词没听清，算你说对了`] : [])] })

  if (!matched || (contentSaid === 0 && matched <= 1)) return end(0, '没有说到原句里的词')
  if (!missCt && !missFn && !swapCt && !swapFn && !form && !extra.length && !again && !a.moved) return end(5, '和原句一字不差')

  // 后半截没说出来：官方说明里这是 2 分的典型样子
  let tail = 0
  for (let i = n - 1; i >= 0 && !said(ref[i].status); i--) tail++
  const share = content ? contentSaid / content : 0

  const minor = missFn + swapFn <= 2 && extraCt === 0 && extra.length <= 1 && a.moved <= 1 && form <= 2
    && swapCt === 0 && (missCt === 0 || (missCt === 1 && n >= 10 && form === 0))
  if (minor) return end(4, '意思都在，有小出入')
  if (share >= 0.6 && tail < n * 0.35) return end(3, '大半说到了，有些意思不准')
  // 只对上几个小词不算：the、of 哪句话里都有
  if (share >= 0.25 || (contentSaid && matched >= 3)) return end(2, tail >= n * 0.35 ? '后半句没说出来' : '缺的比较多')
  return end(1, '只说出几个词')
}
