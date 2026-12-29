// 听后复述的练习台：放一句 → 嘀 → 录 → 看结果 → 下一句
import { useCallback, useEffect, useRef, useState } from 'react'
import { ear } from '../asr/client.ts'
import { autoStop, Engine, MicError, type Lost, type Take } from '../audio/engine.ts'
import { secondsFor, voiceUrl, type RepeatSet } from '../content.ts'
import { newId, useTrouble, type Attempt, type RepeatRun } from '../store/db.ts'
import { change, settings, useSettings } from '../store/settings.ts'
import { keep, transcribe } from '../store/transcribe.ts'
import { useEar, usePlayer } from '../ui/hooks.ts'
import { Icon } from '../ui/Icon.tsx'
import { Broken, MicHelp, NotSaved } from '../ui/Problems.tsx'
import { Result } from '../ui/Result.tsx'
import { Route } from '../ui/Route.tsx'

type Phase =
  | { at: 'intro' }
  | { at: 'scene' }
  | { at: 'play' | 'ready' | 'record' | 'think' | 'result' | 'silent'; i: number }
  | { at: 'broken'; i: number; why?: Lost | 'ear' }
  | { at: 'finish' }

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

export function Repeat({ set, onExit, onDone }: { set: RepeatSet; onExit: () => void; onDone: (run: RepeatRun) => void }) {
  const n = set.items.length
  const [phase, setPhase] = useState<Phase>({ at: 'intro' })
  const [error, setError] = useState<MicError | null>(null)
  const [eng, setEng] = useState<Engine | null>(null)
  const engRef = useRef<Engine | null>(null)
  const { each } = useSettings()
  const model = useEar(), saving = useTrouble()
  const turn = useRef(0) // 每走一步加一，旧的那步醒来发现不对就自己停下
  const run = useRef<RepeatRun>({ id: '', kind: 'repeat', set: set.id, at: 0, tries: set.items.map(() => []) })
  const orb = useRef<HTMLDivElement>(null)
  const left = useRef<HTMLElement>(null)
  const finishTake = useRef<(() => void) | null>(null)
  const pending = useRef<Promise<unknown>[]>([])
  const now = useRef(phase)
  now.current = phase
  const player = usePlayer(eng)

  useEffect(() => () => { turn.current++; engRef.current?.close() }, [])
  // 后面几句的声音先取好，省得到时候等
  useEffect(() => { if (eng) set.items.forEach((_, i) => void eng.load(voiceUrl('repeat', set.id, i + 1)).catch(() => {})) }, [eng, set])

  /** 打开麦克风。中途断过，点「再来」也走这里 */
  const open = async (me: number) => {
    const e = await Engine.open()
    if (me !== turn.current) { e.close(); return }
    e.onLost = (why) => {
      const p = now.current
      if (p.at !== 'scene' && p.at !== 'play' && p.at !== 'ready' && p.at !== 'record') return
      turn.current++
      finishTake.current = null
      setPhase({ at: 'broken', i: 'i' in p ? p.i : 0, why })
    }
    engRef.current?.close()
    engRef.current = e
    setEng(e)
    return e
  }

  const start = async () => {
    const me = ++turn.current
    setError(null)
    ear.load(settings().size)
    try {
      const e = await open(me)
      if (!e) return
      run.current = { id: newId('r'), kind: 'repeat', set: set.id, at: Date.now(), tries: set.items.map(() => []) }
      setPhase({ at: 'scene' })
      await e.play(voiceUrl('repeat', set.id, 'scene')).catch(() => {})
      if (me === turn.current) { await sleep(500); if (me === turn.current) void ask(0) }
    } catch (x) {
      if (me === turn.current) setError(x instanceof MicError ? x : new MicError('other', x))
    }
  }

  const ask = async (i: number) => {
    const me = ++turn.current, live = () => me === turn.current
    player.stop()
    setPhase({ at: 'play', i })
    try {
      const e = engRef.current?.alive ? engRef.current : await open(me)
      if (!e) return
      await sleep(350)
      if (!live()) return
      await e.play(voiceUrl('repeat', set.id, i + 1))
      if (!live()) return
      setPhase({ at: 'ready', i })
      await sleep(450)
      if (!live()) return
      await e.beep()
      if (!live()) return
      await record(i, me)
    } catch (x) { if (live()) setPhase({ at: 'broken', i, why: document.hidden ? 'away' : x instanceof MicError ? 'mic' : undefined }) }
  }

  const record = async (i: number, me: number) => {
    const e = engRef.current!, limit = secondsFor(set.items[i].text)
    setPhase({ at: 'record', i })
    let take: Take | null = null, over = false
    const end = () => { if (!over && take) { over = true; finishTake.current = null; void got(i, me, take) } }
    const watch = autoStop(set.items[i].text.split(/\s+/).length * 0.34, end)
    take = e.record((level, sec) => {
      orb.current?.style.setProperty('--lv', String(1 + Math.min(0.24, level * 1.9)))
      if (left.current) left.current.style.width = `${Math.max(0, 100 - (sec / limit) * 100)}%`
      watch(level, sec)
      if (sec >= limit) end()
    })
    finishTake.current = end
    // 麦克风没动静时上面不会被叫到，这里兜底
    setTimeout(() => { if (me === turn.current) end() }, limit * 1000 + 1500)
  }

  const got = async (i: number, me: number, take: Take) => {
    setPhase(settings().each ? { at: 'think', i } : i + 1 < n ? { at: 'play', i: i + 1 } : { at: 'finish' }) // 手一点就要有反应
    const mine = run.current, pcm = await take.stop()
    void show(i, me, keep(mine, i, pcm)) // 这时候退出去了也照样存，录都录了
    if (me !== turn.current || settings().each) return
    // 像考试一样，不停下来看
    if (i + 1 < n) void ask(i + 1)
    else void finish()
  }

  /** 等一段听写完。人还在这一步等着，就把结果亮出来 */
  const show = async (i: number, me: number, job: ReturnType<typeof keep>) => {
    pending.current.push(job.catch(() => {}))
    try {
      const t = (await job) as Attempt | undefined
      if (me === turn.current) setPhase({ at: t?.heard.speech.length ? 'result' : 'silent', i })
    } catch { if (me === turn.current) setPhase({ at: 'broken', i, why: 'ear' }) }
  }
  const hearAgain = (i: number) => {
    const t = run.current.todo?.findLast((x) => x.i === i)
    if (!t) return void ask(i)
    setPhase({ at: 'think', i })
    void show(i, ++turn.current, transcribe(run.current, i, t.clip))
  }

  const finish = async () => {
    const me = ++turn.current
    player.stop()
    setPhase({ at: 'finish' })
    await Promise.all(pending.current)
    if (me === turn.current) onDone(run.current)
  }

  const next = (i: number) => { if (i + 1 < n) void ask(i + 1); else void finish() }
  const leave = useCallback(() => { turn.current++; onExit() }, [onExit])

  // 键盘：空格是「主按钮」
  const main = useRef<() => void>(() => {})
  main.current = phase.at === 'intro' ? () => void start() : phase.at === 'record' ? () => finishTake.current?.() : phase.at === 'result' ? () => next(phase.i) : () => {}
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.code === 'Space' && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); main.current() } }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])

  const i = 'i' in phase ? phase.i : 0
  const attempt = run.current.tries[i]?.at(-1)
  return (
    <main className="stage">
      <div className="stage-bar">
        <button className="icon-btn" onClick={leave} aria-label="退出"><Icon name="b:x" /></button>
        <span className="t">{set.title}</span>
        {'i' in phase && <span className="n num">{i + 1} / {n}</span>}
      </div>
      {phase.at !== 'intro' && phase.at !== 'scene' && (
        <Route stops={set.items.map((x) => x.icon)} at={phase.at === 'finish' ? n : i} done={run.current.tries.map((t) => (each && t[0] ? t[0].score.score : null))} />
      )}

      {phase.at === 'intro' && (
        <>
          <div className="stage-mid">
            <div className="orb"><Icon name={set.icon} /></div>
            <h1 className="say">{set.title}</h1>
            <p className="say-sub">{set.sceneZh}一共七句，每句只放一遍。听到「嘀」一声就照着说。</p>
            {error && <p className="say-sub" style={{ color: '#ffc4ae' }}><MicHelp error={error} /></p>}
          </div>
          <div className="stage-foot">
            <button className="btn lime" onClick={() => void start()}>开始</button>
            <button className="toggle" style={{ flexBasis: '100%', justifyContent: 'center' }} role="switch" aria-checked={each} onClick={() => change({ each: !each })}>每句说完就看结果<span className={`switch ${each ? 'on' : ''}`} /></button>
          </div>
        </>
      )}

      {phase.at === 'scene' && (
        <>
          <div className="stage-mid">
            <div className="orb"><Icon name="user-sound" /></div>
            <p className="say-sub en" lang="en">{set.scene}</p>
          </div>
          <div className="stage-foot"><button className="btn ghost" onClick={() => { engRef.current?.stop(); void ask(0) }}>跳过</button></div>
        </>
      )}

      {(phase.at === 'play' || phase.at === 'ready' || phase.at === 'record') && (
        <>
          <div className="stage-mid">
            <div ref={orb} className={`orb ${phase.at === 'record' ? 'rec' : ''}`} key={phase.at === 'record' ? 'rec' : 'pic'}>
              <Icon name={phase.at === 'record' ? 'microphone' : set.items[i].icon} />
            </div>
            <p className="say">{phase.at === 'play' ? '听' : phase.at === 'ready' ? '准备' : '轮到你说'}</p>
            <div className="count" style={{ visibility: phase.at === 'record' ? 'visible' : 'hidden' }}><i ref={left} style={{ width: '100%' }} /></div>
          </div>
          <div className="stage-foot">
            {phase.at === 'record' && <button className="btn lime" onClick={() => finishTake.current?.()}>说完了</button>}
          </div>
        </>
      )}

      {(phase.at === 'think' || phase.at === 'finish') && (
        <div className="stage-mid">
          <Thinking />
          <p className="say">{model.at === 'loading' ? '听写模型还在下载' : saving === 'slow' ? '录音还没存好' : phase.at === 'finish' ? '在整理这一套' : '在听你说了什么'}</p>
          {(model.at === 'loading' || saving === 'slow') && (
            <>
              <p className="say-sub">{saving === 'slow' ? '浏览器这会儿存得慢，先别关网页。' : '第一次用才需要等。录音存好了，'}可以先往下走，结果会自己补上。</p>
              <button className="btn ghost" onClick={() => (phase.at === 'think' && i + 1 < n ? next(i) : onDone(run.current))}>{phase.at === 'think' && i + 1 < n ? '先练下一句' : '先看小结'}</button>
            </>
          )}
        </div>
      )}

      {phase.at === 'silent' && (
        <>
          <div className="stage-mid">
            <div className="orb"><Icon name="ear" /></div>
            <p className="say">没听到你的声音</p>
            <p className="say-sub">离麦克风近一点，听到「嘀」以后再开口。</p>
          </div>
          <div className="stage-foot"><button className="btn lime" onClick={() => void ask(i)}>这句再来</button><button className="btn ghost" onClick={() => next(i)}>跳到下一句</button></div>
        </>
      )}
      {phase.at === 'broken' && (
        <>
          <Broken what="这一句" why={phase.why} />
          <div className="stage-foot">
            {phase.why === 'ear' ? <button className="btn lime" onClick={() => hearAgain(i)}>再听写一次</button> : <button className="btn lime" onClick={() => void ask(i)}>这句再来</button>}
            <button className="btn ghost" onClick={() => next(i)}>{i + 1 < n ? '跳到下一句' : '看小结'}</button>
          </div>
        </>
      )}

      {phase.at === 'result' && attempt && (
        <>
          <div className="stage-mid" style={{ justifyContent: 'flex-start' }}>
            <NotSaved />
            <Result attempt={attempt} first={run.current.tries[i].length > 1 ? run.current.tries[i][0] : undefined} voice={voiceUrl('repeat', set.id, i + 1)} player={player} />
          </div>
          <div className="stage-foot">
            <button className="btn ghost" onClick={() => void ask(i)}><Icon name="b:arrow-counter-clockwise" />再说一遍</button>
            <button className="btn lime" onClick={() => next(i)}>{i + 1 < n ? '下一句' : '看小结'}<Icon name="b:arrow-right" /></button>
          </div>
        </>
      )}
    </main>
  )
}

export const Thinking = () => (
  <div className="think" aria-hidden><svg viewBox="0 0 360 60"><path d="M10 34C40 2 62 2 92 30s52 28 82 0 52-28 82 0 52 28 82 0" fill="none" stroke="#d8f36a" strokeWidth={10} strokeLinecap="round" /></svg></div>
)
