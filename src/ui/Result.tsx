import type { Attempt } from '../store/db.ts'
import type { usePlayer } from './hooks.ts'
import { Icon } from './Icon.tsx'
import { Sentence } from './Sentence.tsx'

export const tone = (score: number) => (score >= 4 ? '' : score === 3 ? 'mid' : 'low')

/** 一句的结果卡 */
export function Result({ attempt, first, voice, player, bare }: { attempt: Attempt; /** 重练时，第一遍的成绩 */ first?: Attempt; voice: string; player: ReturnType<typeof usePlayer>; bare?: boolean }) {
  const { a, score, flow, heard, clip } = attempt
  const mine = `clip:${clip}`
  const now = player.playing === mine ? heard.words.findIndex((w) => player.time >= w.start - 0.03 && player.time < w.end) : -1
  const longest = flow.pauses.reduce((m, p) => Math.max(m, p.sec), 0)
  const body = (
    <>
      <div className="sheet-top">
        <div className={`score ${tone(score.score)}`} aria-label={`估分 ${score.score}，满分 5`}><b className="num">{score.score}</b><span>/ 5</span></div>
        <div className="why">
          <b>{score.why[0]}{longest >= 1 ? '，中间卡了一下' : ''}</b>
          <span>{[...score.why.slice(1), first ? `第一遍是 ${first.score.score} 分` : ''].filter(Boolean).join('；')}</span>
        </div>
      </div>
      <Sentence a={a} flow={flow} now={now} onWord={(h) => { const w = heard.words[h]; if (w) void player.play(mine, Math.max(0, w.start - 0.25), Math.min(heard.sec, w.end + 0.35)) }} />
      <div className="listen">
        <button className="btn edge small" onClick={() => (player.playing === voice ? player.stop() : void player.play(voice))}><Icon name={player.playing === voice ? 'b:stop' : 'b:speaker-high'} />听原句</button>
        <button className="btn edge small" onClick={() => (player.playing === mine ? player.stop() : void player.play(mine, Math.max(0, flow.onset - 0.2)))}><Icon name={player.playing === mine ? 'b:stop' : 'b:play'} />听我说的</button>
      </div>
    </>
  )
  return bare ? body : <section className="sheet">{body}</section>
}
