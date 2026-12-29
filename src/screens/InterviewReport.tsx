import { useState } from 'react'
import { ANSWER_SECONDS, interviewSet, voiceUrl } from '../content.ts'
import { brief } from '../core/brief.ts'
import { useChanges, type Answer, type InterviewRun } from '../store/db.ts'
import { Icon } from '../ui/Icon.tsx'
import { usePlayer } from '../ui/hooks.ts'
import { NotSaved, Todo } from '../ui/Problems.tsx'
import { Gap, secs } from '../ui/Sentence.tsx'

type Player = ReturnType<typeof usePlayer>

export function InterviewReport({ run, onBack, onAgain }: { run: InterviewRun; onBack: () => void; onAgain: () => void }) {
  const set = interviewSet(run.set)
  const player = usePlayer()
  const [copied, setCopied] = useState(false)
  const [text, setText] = useState('')
  useChanges() // 后面听写好的补进来，跟着重画
  if (!set) return null
  const copy = async () => {
    const t = brief(set.scene, run.answers.map((a, i) => ({ question: set.questions[i].text, words: a?.heard.words ?? [], pauses: a?.flow.pauses ?? [], seconds: a?.flow.span ?? 0, wpm: a?.flow.wpm ?? 0, none: a?.heard.speech.length ? '说了话，电脑没听写出来，这题不用评' : run.todo?.some((t) => t.i === i) ? '录下来了，还没听写，这题不用评' : undefined })))
    try { await navigator.clipboard.writeText(t); setCopied(true); setTimeout(() => setCopied(false), 2500) } catch { setText(t) }
  }
  return (
    <main className="page">
      <div className="col">
        <div className="page-bar"><button className="icon-btn" onClick={onBack} aria-label="回首页"><Icon name="b:arrow-left" /></button><h1>{set.title}</h1></div>
        <NotSaved />
        <Todo run={run} />
        <div className="tips">
          <div className="tip"><Icon name="chat-circle-text" /><div>这里只看说得顺不顺。答得好不好、语法对不对，点下面的按钮把文字稿复制下来，贴给你常用的聊天机器人，它会照着评。
            <div style={{ marginTop: 12 }}><button className="btn pine small" onClick={() => void copy()}><Icon name={copied ? 'b:check' : 'b:copy'} />{copied ? '复制好了，去粘贴吧' : '复制四题，找 AI 点评'}</button></div>
            {text && <textarea readOnly value={text} rows={6} style={{ width: '100%', marginTop: 12, font: 'inherit', fontSize: 15 }} onFocus={(e) => e.target.select()} aria-label="文字稿，长按全选复制" />}
          </div></div>
        </div>
        <div style={{ marginTop: 18 }}>
          {set.questions.map((q, i) => <AnswerCard key={i} no={i + 1} question={q.text} gist={q.gist} answer={run.answers[i]} waiting={run.todo?.find((t) => t.i === i)?.clip} voice={voiceUrl('interview', set.id, i + 1)} player={player} />)}
        </div>
        <div className="acts"><button className="btn pine" onClick={onAgain}><Icon name="b:arrow-counter-clockwise" />再面一次</button><button className="btn edge" onClick={onBack}>换一套</button></div>
      </div>
    </main>
  )
}

function AnswerCard({ no, question, gist, answer, waiting, voice, player }: { no: number; question: string; gist: string; answer: Answer | null; /** 录下来了、还没听写的录音 */ waiting?: string; voice: string; player: Player }) {
  const mine = answer || waiting ? `clip:${answer?.clip ?? waiting}` : ''
  const empty = !answer || !answer.heard.words.length
  const time = player.playing === mine ? player.time : -1
  const gaps = new Map(answer?.flow.pauses.map((p) => [p.after, p]) ?? [])
  return (
    <section className="ans">
      <p className="q" lang="en"><span className="no num">{no}</span>{question}</p>
      <p className="muted">{gist}</p>
      {empty ? <p className="muted" style={{ marginTop: 14 }}>{answer ? (answer.heard.speech.length ? '听到了声音，没听出说的是什么。点「听我说的」听听录得清不清楚。' : '这题没听到你说话。') : waiting ? '录下来了，还没听写。' : '这题没答。'}</p> : (
        <>
          <div className="stats num">
            <div><b>{Math.round(answer.flow.span)}<small>秒</small></b>从开口到说完</div>
            <div><b>{answer.flow.wpm}<small>词</small></b>平均每分钟</div>
            <div><b>{answer.flow.run}<small>词</small></b>一口气最多说了</div>
            <div><b>{answer.flow.pauses.length}<small>处</small></b>停了一秒以上</div>
          </div>
          <Tape answer={answer} time={time} onSeek={(t) => void player.play(mine, t)} />
          <div className="tape-cap num"><span>0 秒</span><span>{ANSWER_SECONDS} 秒</span></div>
          <p className="talk" lang="en">
            {answer.heard.words.map((w, i) => (
              <span key={i}>
                <span className={time >= w.start - 0.03 && time < w.end ? 'now' : ''}>{w.raw}</span>
                {gaps.has(i) ? <span onClick={() => void player.play(mine, Math.max(0, gaps.get(i)!.start - 1.5), gaps.get(i)!.start + gaps.get(i)!.sec + 1.2)}><Gap sec={gaps.get(i)!.sec} /></span> : ' '}
              </span>
            ))}
          </p>
        </>
      )}
      <div className="listen">
        <button className="btn edge small" onClick={() => (player.playing === voice ? player.stop() : void player.play(voice))}><Icon name={player.playing === voice ? 'b:stop' : 'b:speaker-high'} />听问题</button>
        {mine && <button className="btn edge small" onClick={() => (player.playing === mine ? player.stop() : void player.play(mine))}><Icon name={player.playing === mine ? 'b:stop' : 'b:play'} />听我说的</button>}
      </div>
    </section>
  )
}

/** 45 秒的带子：有声音的地方是线，停了一秒以上的地方标出来。点哪里从哪里放 */
function Tape({ answer, time, onSeek }: { answer: Answer; time: number; onSeek: (t: number) => void }) {
  const W = 1000, x = (t: number) => (Math.min(t, ANSWER_SECONDS) / ANSWER_SECONDS) * W
  return (
    <svg className="tape" viewBox={`0 0 ${W} 44`} preserveAspectRatio="none" role="img" aria-label={`停了一秒以上的有 ${answer.flow.pauses.length} 处`}
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onSeek(Math.min(answer.heard.sec - 0.1, ((e.clientX - r.left) / r.width) * ANSWER_SECONDS)) }}>
      <rect x={0} y={20} width={W} height={4} rx={2} fill="#dfe7e0" />
      {answer.flow.pauses.map((p, i) => <rect key={i} x={x(p.start)} y={6} width={Math.max(2, x(p.start + p.sec) - x(p.start))} height={32} fill="#fdf0cf" />)}
      {answer.heard.speech.map(([a, b], i) => <rect key={i} x={x(a)} y={16} width={Math.max(2, x(b) - x(a))} height={12} rx={3} fill="#1b9a68" />)}
      {time >= 0 && <rect x={x(time) - 1.5} y={2} width={3} height={40} fill="#ff6a42" />}
      <title>{`最长停了 ${secs(answer.flow.pauses.reduce((m, p) => Math.max(m, p.sec), 0))} 秒`}</title>
    </svg>
  )
}
