// 一句话的结果：词下面一条线。说到了线就连着，停顿断开，漏掉的是空心。
import { Fragment, type ReactNode } from 'react'
import type { Alignment, RefWord } from '../core/align.ts'
import type { Flow } from '../core/pauses.ts'
import { Icon } from './Icon.tsx'

const note = (w: RefWord): string => {
  switch (w.status) {
    case 'miss': return '漏了'
    case 'swap': return `说成 ${w.heard}`
    case 'form': return `说成 ${w.heard}`
    case 'moved': return '位置换了'
    case 'unsure': return '没听清'
    default: return ''
  }
}

export const secs = (s: number) => (s < 9.95 ? s.toFixed(1) : s.toFixed(0))
export const Gap = ({ sec }: { sec: number }) => <span className="gap"><Icon name="b:pause" />停 {secs(sec)} 秒</span>

export function Sentence({ a, flow, now = -1, onWord }: { a: Alignment; flow: Flow; /** 正在放到听写里的第几个词 */ now?: number; onWord?: (hyp: number) => void }) {
  // 停顿是按听写里的词记的，换算成在原句哪个词后面
  const pauseAfter = new Map<number, number>()
  for (const p of flow.pauses) {
    let at = -1
    a.ref.forEach((w, i) => { if (w.hyp !== undefined && w.hyp <= p.after) at = Math.max(at, i) })
    if (at >= 0 && at < a.ref.length - 1) pauseAfter.set(at, (pauseAfter.get(at) ?? 0) + p.sec)
  }
  const inserted = (i: number): ReactNode => {
    const here = a.extras.filter((e) => e.after === i && e.kind !== 'filler')
    const again = here.filter((e) => e.kind === 'again'), extra = here.filter((e) => e.kind === 'extra')
    return (
      <>
        {again.length > 0 && <span className="chip"><span className="ins again">重说 {again.map((e) => e.raw).join(' ')}</span></span>}
        {extra.length > 0 && <span className="chip"><span className="ins">多了 {extra.map((e) => e.raw).join(' ')}</span></span>}
      </>
    )
  }
  const cut = (i: number) => pauseAfter.has(i) || a.extras.some((e) => e.after === i && e.kind !== 'filler')
  return (
    <div className="line" lang="en">
      {inserted(-1)}
      {a.ref.map((w, i) => {
        const tap = onWord && w.hyp !== undefined ? () => onWord(w.hyp!) : undefined
        const cls = ['w', w.status, i === 0 || cut(i - 1) ? 'a' : '', i === a.ref.length - 1 || cut(i) ? 'z' : '', w.hyp !== undefined && w.hyp === now ? 'now' : ''].join(' ')
        return (
          <Fragment key={i}>
            <span className={cls} onClick={tap} role={tap ? 'button' : undefined}>
              <span className="t">{w.raw}</span>
              {/* 说明比词宽时把词撑开，免得和旁边的叠在一起 */}
              {w.status !== 'ok' && <><span className="n">{note(w)}</span><span className="n ghost" aria-hidden>{note(w)}</span></>}
            </span>
            {pauseAfter.has(i) && <span className="chip"><Gap sec={pauseAfter.get(i)!} /></span>}
            {inserted(i)}
          </Fragment>
        )
      })}
    </div>
  )
}

/** 一句话的缩影：有声音的地方是线，停顿是空 */
export function Thread({ heard }: { heard: { speech: [number, number][]; sec: number } }) {
  if (!heard.speech.length) return null
  const a = heard.speech[0][0], b = heard.speech[heard.speech.length - 1][1], len = Math.max(0.1, b - a)
  return (
    <span className="thread" aria-hidden>
      {heard.speech.map(([s, e], i) => <i key={i} style={{ left: `${((s - a) / len) * 100}%`, width: `${((e - s) / len) * 100}%` }} />)}
    </span>
  )
}
