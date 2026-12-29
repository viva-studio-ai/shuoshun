// 模拟面试：对方问一句，嘀，答 45 秒，四题连着来，最后一起看
import { useEffect, useRef, useState } from 'react'
import { ear } from '../asr/client.ts'
import { Engine, MicError, type Lost, type Take } from '../audio/engine.ts'
import { ANSWER_SECONDS, voiceUrl, type InterviewSet } from '../content.ts'
import { newId, useTrouble, type InterviewRun } from '../store/db.ts'
import { settings } from '../store/settings.ts'
import { keep } from '../store/transcribe.ts'
import { useEar } from '../ui/hooks.ts'
import { Icon } from '../ui/Icon.tsx'
import { Broken, MicHelp } from '../ui/Problems.tsx'
import { Thinking } from './Repeat.tsx'

type Phase = { at: 'intro' | 'scene' | 'finish' } | { at: 'ask' | 'ready' | 'record'; i: number } | { at: 'broken'; i: number; why?: Lost }
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

export function Interview({ set, onExit, onDone }: { set: InterviewSet; onExit: () => void; onDone: (run: InterviewRun) => void }) {
  const n = set.questions.length
  const [phase, setPhase] = useState<Phase>({ at: 'intro' })
  const [error, setError] = useState<MicError | null>(null)
  const [show, setShow] = useState(false)
  const [sec, setSec] = useState(0)
  const model = useEar(), saving = useTrouble()
  const engRef = useRef<Engine | null>(null)
  const turn = useRef(0)
  const orb = useRef<HTMLDivElement>(null)
  const endTake = useRef<(() => void) | null>(null)
  const jobs = useRef<Promise<unknown>[]>([])
  const now = useRef(phase)
  now.current = phase
  const run = useRef<InterviewRun>({ id: '', kind: 'interview', set: set.id, at: 0, answers: set.questions.map(() => null) })
  useEffect(() => () => { turn.current++; engRef.current?.close() }, [])

  /** 打开麦克风。中途断过，点「再来」也走这里 */
  const open = async (me: number) => {
    const e = await Engine.open()
    if (me !== turn.current) { e.close(); return }
    e.onLost = (why) => {
      const p = now.current
      if (p.at === 'intro' || p.at === 'finish' || p.at === 'broken') return
      turn.current++
      endTake.current = null
      setPhase({ at: 'broken', i: 'i' in p ? p.i : 0, why })
    }
    engRef.current?.close()
    engRef.current = e
    return e
  }

  const start = async () => {
    const me = ++turn.current
    setError(null)
    ear.load(settings().size)
    try {
      const e = await open(me)
      if (!e) return
      set.questions.forEach((_, i) => void e.load(voiceUrl('interview', set.id, i + 1)).catch(() => {}))
      run.current = { id: newId('i'), kind: 'interview', set: set.id, at: Date.now(), answers: set.questions.map(() => null) }
      setPhase({ at: 'scene' })
      await e.play(voiceUrl('interview', set.id, 'scene')).catch(() => {})
      if (me === turn.current) { await sleep(600); if (me === turn.current) void ask(0) }
    } catch (x) {
      if (me === turn.current) setError(x instanceof MicError ? x : new MicError('other', x))
    }
  }

  const ask = async (i: number) => {
    const me = ++turn.current, live = () => me === turn.current
    setPhase({ at: 'ask', i })
    try {
      const e = engRef.current?.alive ? engRef.current : await open(me)
      if (!e) return
      await sleep(400)
      if (!live()) return
      await e.play(voiceUrl('interview', set.id, i + 1))
      if (!live()) return
      setPhase({ at: 'ready', i })
      await sleep(350)
      if (!live()) return
      await e.beep()
      if (!live()) return
      record(i, me)
    } catch (x) { if (live()) setPhase({ at: 'broken', i, why: document.hidden ? 'away' : x instanceof MicError ? 'mic' : undefined }) }
  }

  const record = (i: number, me: number) => {
    const e = engRef.current!
    setSec(0)
    setPhase({ at: 'record', i })
    let take: Take | null = null, over = false, shown = 0
    const end = () => { if (!over && take) { over = true; endTake.current = null; void got(i, me, take) } }
    take = e.record((level, s) => {
      orb.current?.style.setProperty('--lv', String(1 + Math.min(0.24, level * 1.9)))
      if (Math.floor(s) !== shown) { shown = Math.floor(s); setSec(shown) }
      if (s >= ANSWER_SECONDS) end()
    })
    endTake.current = end
    setTimeout(() => { if (me === turn.current) end() }, ANSWER_SECONDS * 1000 + 1500)
  }

  const got = async (i: number, me: number, take: Take) => {
    setPhase(i + 1 < n ? { at: 'ask', i: i + 1 } : { at: 'finish' }) // 手一点就要有反应
    const mine = run.current, pcm = await take.stop()
    jobs.current.push(keep(mine, i, pcm).catch(() => {})) // 这时候退出去了也照样存。没听写成的，报告里能补
    if (me !== turn.current) return
    if (i + 1 < n) return void ask(i + 1)
    const done = ++turn.current
    await Promise.all(jobs.current)
    if (done === turn.current) onDone(mine)
  }

  const i = 'i' in phase ? phase.i : 0
  const remain = ANSWER_SECONDS - sec
  return (
    <main className="stage">
      <div className="stage-bar">
        <button className="icon-btn" onClick={() => { turn.current++; onExit() }} aria-label="退出"><Icon name="b:x" /></button>
        <span className="t">{set.title}</span>
        {'i' in phase && <span className="n num">{i + 1} / {n}</span>}
      </div>
      {phase.at === 'intro' && (
        <>
          <div className="stage-mid">
            <div className="orb"><Icon name={set.icon} /></div>
            <h1 className="say">{set.title}</h1>
            <p className="say-sub">{set.sceneZh}每问一句，听到「嘀」就开始答，最多 45 秒。四题连着来，最后一起看。</p>
            {error && <p className="say-sub" style={{ color: '#ffc4ae' }}><MicHelp error={error} /></p>}
          </div>
          <div className="stage-foot"><button className="btn lime" onClick={() => void start()}>开始</button></div>
        </>
      )}
      {phase.at === 'scene' && (
        <>
          <div className="stage-mid"><div className="orb"><Icon name="user-sound" /></div><p className="say-sub en" lang="en">{set.scene}</p></div>
          <div className="stage-foot"><button className="btn ghost" onClick={() => { engRef.current?.stop(); void ask(0) }}>跳过</button></div>
        </>
      )}
      {(phase.at === 'ask' || phase.at === 'ready' || phase.at === 'record') && (
        <>
          <div className="stage-mid">
            <div ref={orb} className={`orb ${phase.at === 'record' ? 'rec' : ''}`} key={phase.at === 'record' ? 'rec' : 'ask'}><Icon name={phase.at === 'record' ? 'microphone' : 'user-sound'} /></div>
            {phase.at === 'record'
              ? <p className="say num" role="timer">还剩 {remain} 秒</p>
              : <p className="say">{phase.at === 'ask' ? '听问题' : '准备'}</p>}
            {show
              ? <p className="say-sub en" lang="en">{set.questions[i].text}</p>
              : <button className="toggle" onClick={() => setShow(true)}><Icon name="b:text-aa" />没听清？看问题的文字</button>}
          </div>
          <div className="stage-foot">{phase.at === 'record' && <button className="btn lime" onClick={() => endTake.current?.()}>说完了</button>}</div>
        </>
      )}
      {phase.at === 'broken' && (
        <>
          <Broken what="这一题" why={phase.why} />
          <div className="stage-foot"><button className="btn lime" onClick={() => void ask(i)}>这题再来</button></div>
        </>
      )}
      {phase.at === 'finish' && (
        <div className="stage-mid">
          <Thinking />
          <p className="say">{model.at === 'loading' ? '听写模型还在下载' : saving === 'slow' ? '录音还没存好' : '在整理你的回答'}</p>
          {(model.at === 'loading' || saving === 'slow') && (
            <>
              <p className="say-sub">{saving === 'slow' ? '浏览器这会儿存得慢，先别关网页。' : '第一次用才需要等。录音存好了，'}可以先看报告，结果会自己补上。</p>
              <button className="btn ghost" onClick={() => onDone(run.current)}>先看报告</button>
            </>
          )}
        </div>
      )}
    </main>
  )
}
