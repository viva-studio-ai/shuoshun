import { useEffect, useState } from 'react'
import { interviewSets, repeatSets } from '../content.ts'
import { allRuns, repeatTotal, type Run } from '../store/db.ts'
import { Demo } from '../ui/Demo.tsx'
import { EarBar } from '../ui/EarBar.tsx'
import { Icon } from '../ui/Icon.tsx'
import { useNarrow } from '../ui/hooks.ts'
import { NotSaved } from '../ui/Problems.tsx'
import { SettingsBox } from '../ui/Settings.tsx'

export const Logo = () => (
  <svg viewBox="0 0 88 52" aria-hidden><g fill="none" stroke="#d8f36a" strokeWidth={9} strokeLinecap="round"><path d="M6 31c9-19 21-19 29-4 3 5 6 9 10 11" /><path d="M59 41c6-3 9-10 12-16 4-7 7-10 11-10" /></g><circle cx={52} cy={43.5} r={3.4} fill="#ff6a42" /></svg>
)

export function Home() {
  const narrow = useNarrow()
  const [runs, setRuns] = useState<Run[]>([])
  const [box, setBox] = useState(false)
  useEffect(() => { void allRuns().then(setRuns, () => {}) }, [box])
  // 半路退出的不算，做到最后一句的才把分数摆出来
  const last = (kind: Run['kind'], id: string) => runs.find((r) => r.kind === kind && r.set === id && (r.kind === 'interview' || r.tries.at(-1)?.length))

  return (
    <main className="home">
      <header className="hero">
        <div className="bar">
          <span className="brand"><Logo />说顺</span>
          <nav>
            <button onClick={() => { location.hash = '#/history' }}><Icon name="b:clock-counter-clockwise" label="记录" /><span>记录</span></button>
            <button onClick={() => setBox(true)}><Icon name="b:gear-six" label="设置" /><span>设置</span></button>
          </nav>
        </div>
        <div className="hero-in">
          <h1>听一句，说一句。</h1>
          <p className="lead">说完就看到哪里漏了，哪里卡了。照 2026 年 TOEFL iBT® 口语考试（托福）的两种题练，录音不离开你的设备。</p>
          <ul className="plain" aria-label="用之前先知道">
            <li><b>分数是估的</b>，不是官方分数。这个工具和 ETS 没有关系。</li>
            <li><b>听不出发音好坏</b>，只看词对不对、全不全，停在哪里。</li>
            <li><b>会听错</b>。口音重、周围吵的时候，错得更多。</li>
          </ul>
          <Demo narrow={narrow} />
        </div>
      </header>
      <EarBar />
      <div className="wrap-pad">
        <NotSaved />
        <section className="sets">
          <div className="sets-head"><h2>听后复述</h2><p>听一遍，一字不差地说出来。每套七句，越来越长。</p></div>
          <div className="grid">
            {repeatSets.map((s) => {
              const r = last('repeat', s.id)
              return (
                <button key={s.id} className="card" onClick={() => { location.hash = `#/repeat/${s.id}` }}>
                  <span className="pic"><Icon name={s.icon} /></span>
                  <span className="meta">
                    {r?.kind === 'repeat' ? <b className="en num">{repeatTotal(r)}<small> / 35</small></b>
                      : <span className="lv" role="img" aria-label={`难度 ${s.level}，最高 3`}>{[1, 2, 3].map((k) => <i key={k} className={k <= s.level ? 'on' : ''} />)}</span>}
                  </span>
                  <h3>{s.title}</h3><span className="en">{s.titleEn}</span>
                </button>
              )
            })}
          </div>
        </section>
        <section className="sets">
          <div className="sets-head"><h2>模拟面试</h2><p>对方问四个问题，每个答 45 秒，没有准备时间。</p></div>
          <div className="grid">
            {interviewSets.map((s) => (
              <button key={s.id} className="card talkset" onClick={() => { location.hash = `#/interview/${s.id}` }}>
                <span className="pic"><Icon name={s.icon} /></span>
                <span className="meta">{last('interview', s.id) && '练过'}</span>
                <h3>{s.title}</h3><span className="en">{s.titleEn}</span>
              </button>
            ))}
          </div>
        </section>
        <footer className="foot">
          <p>题目都是自己写的，配音是电脑合成的。估分照着官方公开的评分说明来，只能看出词对不对、全不全，不是官方分数。</p>
          <p>TOEFL®、TOEFL iBT® 和「托福」是 ETS 的注册商标。这个工具和 ETS 没有关系，没有得到 ETS 的认可或批准。</p>
          <p lang="en">TOEFL and TOEFL iBT are registered trademarks of ETS. This product is not endorsed or approved by ETS.</p>
        </footer>
      </div>
      {box && <SettingsBox onClose={() => setBox(false)} />}
    </main>
  )
}
