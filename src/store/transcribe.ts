// 录音先存好，再听写。听写没成也不要紧，录音还在，以后随时能补。
import { ear } from '../asr/client.ts'
import type { Heard } from '../asr/listen.ts'
import { fromWav, toWav } from '../audio/wav.ts'
import { repeatSet } from '../content.ts'
import { align, rescue } from '../core/align.ts'
import { flow, PAUSE_REPEAT, PAUSE_TALK } from '../core/pauses.ts'
import { scoreRepeat } from '../core/score.ts'
import { changed, clip as readClip, saveRun, setClip, type Answer, type Attempt, type Run } from './db.ts'

type Done = Attempt | Answer | undefined

/** 第 i 题刚录完：录音和「还没听写」这一笔先一起存好，再听写。半路关掉网页，录音还在，回头能补 */
export function keep(run: Run, i: number, pcm: Float32Array): Promise<Done> {
  const clip = `${run.id}/${i}/${Date.now()}`
  setClip(clip, toWav(pcm))
  run.todo = [...(run.todo ?? []), { i, clip }]
  return once(clip, async () => { await saveRun(run); return hear(run, i, clip, pcm) })
}
/** 补听一段以前录的 */
export function transcribe(run: Run, i: number, clip: string): Promise<Done> {
  return once(clip, async () => {
    const wav = await readClip(clip)
    if (wav) return hear(run, i, clip, fromWav(wav))
    forget(run, clip); void saveRun(run) // 录音没了，补不了
  })
}

/** 正在听写的。练习台交了一段、报告里又点「现在听写」，是同一件事，不做两遍 */
const going = new Map<string, Promise<Done>>()
export const hearing = (clip: string) => going.has(clip)
function once(clip: string, f: () => Promise<Done>): Promise<Done> {
  let p = going.get(clip)
  if (!p) { going.set(clip, (p = f().finally(() => { going.delete(clip); changed() }))); changed() }
  return p
}

/** 听写一段，结果记进去。听写出错会抛出来，那一笔「还没听写」留着 */
async function hear(run: Run, i: number, clip: string, pcm: Float32Array): Promise<Done> {
  const text = run.kind === 'repeat' ? repeatSet(run.set)?.items[i]?.text : undefined
  const heard = await ear.listen(pcm, text ? [text] : [], text ? PAUSE_REPEAT : PAUSE_TALK)
  forget(run, clip)
  let done: Attempt | Answer
  if (run.kind === 'interview') run.answers[i] = done = { heard, flow: flow(heard.words, heard.speech, PAUSE_TALK), clip }
  else {
    const t = done = judge(text ?? '', heard, clip)
    if (heard.speech.length) run.tries[i] = [...run.tries[i], t].sort((a, b) => nth(a.clip) - nth(b.clip))
    else setClip(clip, null) // 没出声的那遍不算，录音也不留
  }
  void saveRun(run)
  return done
}
function judge(text: string, heard: Heard, clip: string): Attempt {
  const a = rescue(align(text, heard.text), heard.clues[0] ?? [])
  return { heard, a, score: scoreRepeat(a), flow: flow(heard.words, heard.speech, PAUSE_REPEAT), clip }
}
/** 录音的名字是「哪次练习/第几句/什么时候录的」 */
const nth = (clip: string) => Number(clip.split('/')[2])
const forget = (run: Run, clip: string) => { run.todo = run.todo?.filter((t) => t.clip !== clip) }
