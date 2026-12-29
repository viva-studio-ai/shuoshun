import { Fragment, useState } from 'react'
import { repeatSet, voiceUrl } from '../content.ts'
import { insight } from '../core/insight.ts'
import { repeatTotal, useChanges, type RepeatRun } from '../store/db.ts'
import { Icon } from '../ui/Icon.tsx'
import { usePlayer } from '../ui/hooks.ts'
import { NotSaved, Todo } from '../ui/Problems.tsx'
import { Result, tone } from '../ui/Result.tsx'
import { secs, Thread } from '../ui/Sentence.tsx'

export function RepeatReport({ run, onBack, onAgain }: { run: RepeatRun; onBack: () => void; onAgain: () => void }) {
  const set = repeatSet(run.set)
  const [open, setOpen] = useState<number | null>(null)
  const player = usePlayer()
  useChanges() // 后面听写好的补进来，跟着重画
  if (!set) return null
  const firsts = run.tries.map((t) => t[0])
  const said = firsts.filter(Boolean).length
  const x = insight(firsts.map((t, i) => t && { text: set.items[i].text, a: t.a, flow: t.flow, score: t.score.score }))
  const perfect = said === set.items.length && firsts.every((t) => t.score.score === 5)
  return (
    <main className="page">
      <div className="col">
        <div className="page-bar"><button className="icon-btn" onClick={onBack} aria-label="回首页"><Icon name="b:arrow-left" /></button><h1>{set.title}</h1></div>
        <div className="total">
          <div className="big num">{said || !run.todo?.length ? <>{repeatTotal(run)}<small> / {set.items.length * 5}</small></> : <small>还没有分数</small>}</div>
          <p className="txt">每句 0 到 5 分，加起来的估分，按第一遍算。官方没有公开怎么把它换成 1 到 6 分的成绩，所以这里不换算。</p>
        </div>
        <NotSaved />
        <Todo run={run} />
        <div className="tips">
          {perfect && <div className="tip"><Icon name="smiley" /><div>七句一字不差。换一套难一点的试试。</div></div>}
          {x.reach && <div className="tip"><Icon name="list-numbers" /><div>{x.reach.ok} 个词以内的句子你都说得全，到 {x.reach.from} 个词开始漏。<small>长句可以分成两截记，先抓住前后两件事，再补小词。</small></div></div>}
          {x.small.length > 0 && <div className="tip"><Icon name="ear" /><div>丢得最多的小词：{x.small.slice(0, 4).map((s) => `${s.word}${s.n > 1 ? ` ${s.n} 次` : ''}`).join('、')}。<small>这些词读得轻，漏一两个还能拿 4 分，漏多了就到 3 分。</small></div></div>}
          {x.endings > 0 && <div className="tip"><Icon name="tag" /><div>有 {x.endings} 处词尾没说对，比如复数的 s、过去式的 ed。</div></div>}
          {x.pause && <div className="tip"><Icon name="hourglass-medium" /><div>卡得最久的一下在第 {x.pause.i + 1} 句：「{x.pause.word}」后面停了 {secs(x.pause.sec)} 秒。</div></div>}
        </div>
        <div className="rows">
          {set.items.map((it, i) => {
            const tries = run.tries[i], t = tries[0], last = tries.at(-1), waiting = run.todo?.findLast((x) => x.i === i)?.clip
            return (
              <div className="row" key={i}>
                <button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} disabled={!t && !waiting}>
                  <span className="i"><Icon name={it.icon} /></span>
                  <span className="s" lang="en">{t ? t.a.ref.map((w, k) => <Fragment key={k}><span className={`m ${w.status}`}>{w.raw}</span> </Fragment>) : it.text}{t && <Thread heard={t.heard} />}</span>
                  <span className={`p num ${t ? tone(t.score.score) : ''}`}>{t ? t.score.score : <small>{waiting ? '还没听写' : '没录'}</small>}{last && tries.length > 1 && last !== t && <small> → {last.score.score}</small>}</span>
                </button>
                {open === i && last && <div className="open"><Result bare attempt={last} first={tries.length > 1 ? t : undefined} voice={voiceUrl('repeat', set.id, i + 1)} player={player} /></div>}
                {open === i && !last && waiting && (
                  <div className="open listen">
                    <button className="btn edge small" onClick={() => void player.play(voiceUrl('repeat', set.id, i + 1))}><Icon name="b:speaker-high" />听原句</button>
                    <button className="btn edge small" onClick={() => void player.play(`clip:${waiting}`)}><Icon name="b:play" />听我说的</button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <div className="acts"><button className="btn pine" onClick={onAgain}><Icon name="b:arrow-counter-clockwise" />再练一遍这套</button><button className="btn edge" onClick={onBack}>换一套</button></div>
      </div>
    </main>
  )
}
