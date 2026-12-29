import { useEffect, useState } from 'react'
import { interviewSet, repeatSet } from '../content.ts'
import { allRuns, removeRun, repeatTotal, type Run } from '../store/db.ts'
import { Icon } from '../ui/Icon.tsx'
import { NotSaved } from '../ui/Problems.tsx'

const when = (t: number) => {
  const d = new Date(t), today = new Date(), hm = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5)
  return days === 0 ? `今天 ${hm}` : days === 1 ? `昨天 ${hm}` : `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${hm}`
}

export function History({ onBack }: { onBack: () => void }) {
  const [runs, setRuns] = useState<Run[] | null>(null)
  const [lost, setLost] = useState(false)
  const [asking, setAsking] = useState('')
  const load = () => allRuns().then((r) => { setRuns(r); setLost(false) }, () => setLost(true))
  useEffect(() => { void load() }, [])
  const sum = (r: Run) => {
    if (r.kind === 'repeat') return { set: repeatSet(r.set), kind: '听后复述', right: r.todo?.length && !r.tries.flat().length ? '' : <>{repeatTotal(r)}<small> / 35</small></> }
    const said = r.answers.filter((a) => a?.heard.words.length)
    const wpm = said.length ? Math.round(said.reduce((s, a) => s + a!.flow.wpm, 0) / said.length) : 0
    return { set: interviewSet(r.set), kind: '模拟面试', right: r.todo?.length && !said.length ? '' : <>{wpm}<small> 词 / 分</small></> }
  }
  return (
    <main className="page">
      <div className="col">
        <div className="page-bar"><button className="icon-btn" onClick={onBack} aria-label="回首页"><Icon name="b:arrow-left" /></button><h1>练习记录</h1></div>
        <NotSaved />
        {lost && <div className="empty"><Icon name="warning" />记录这会儿读不出来，过一会儿再来看。一直不行，就把网页关掉重开。</div>}
        {!lost && runs?.length === 0 && <div className="empty"><Icon name="ear" />还没练过。做完一套，这里就有了。</div>}
        <div className="rows">
          {runs?.map((r) => {
            const s = sum(r)
            if (!s.set) return null
            return (
              <div className="row" key={r.id} style={{ display: 'flex', alignItems: 'center' }}>
                <button style={{ flex: 1 }} onClick={() => { location.hash = `#/history/${r.id}` }}>
                  <span className="i"><Icon name={s.set.icon} /></span>
                  <span className="s" style={{ fontFamily: 'var(--zh)' }}>{s.set.title}<small className="muted" style={{ display: 'block' }}>{s.kind}，{when(r.at)}{r.todo?.length ? `，${r.todo.length} 段还没听写` : ''}</small></span>
                  <span className="p num">{s.right}</span>
                </button>
                {asking === r.id
                  ? <button className="btn coral small" style={{ marginRight: 12 }} onClick={async () => { await removeRun(r); setAsking(''); await load() }}>删掉</button>
                  : <button className="icon-btn" style={{ marginRight: 8, color: 'var(--ink-2)', fontSize: 20 }} aria-label="删掉这条" onClick={() => setAsking(r.id)}><Icon name="b:trash" /></button>}
              </div>
            )
          })}
        </div>
      </div>
    </main>
  )
}
