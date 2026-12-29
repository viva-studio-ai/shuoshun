// 停顿和快慢。停顿用声音检测来找（哪一段有人声），再对到词缝里。

export interface TimedWord { raw: string; start: number; end: number }
/** 有人声的一段，单位秒 */
export type Span = [start: number, end: number]

export interface Pause {
  /** 在第几个词后面 */
  after: number
  start: number
  sec: number
}

export interface Flow {
  /** 从提示音到开口，秒 */
  onset: number
  /** 从开口到说完，秒 */
  span: number
  pauses: Pause[]
  /** 每分钟多少个词（从开口到说完） */
  wpm: number
  /** 中间不停，一口气最多说了几个词 */
  run: number
}

/** 复述时，半秒以上的停顿就看得出来卡了 */
export const PAUSE_REPEAT = 0.5
/** 自己组织语言时，一秒以上才算长停顿 */
export const PAUSE_TALK = 1.0

export function flow(ws: TimedWord[], speech: Span[], min: number): Flow {
  if (!speech.length || !ws.length) return { onset: 0, span: 0, pauses: [], wpm: 0, run: 0 }
  const first = speech[0][0], last = speech[speech.length - 1][1]
  const pauses: Pause[] = []
  for (let i = 1; i < speech.length; i++) {
    const start = speech[i - 1][1], sec = speech[i][0] - start
    if (sec < min) continue
    const after = before(ws, [start, speech[i][0]]) - 1
    if (after < 0 || after >= ws.length - 1) continue
    const old = pauses.find((p) => p.after === after)
    if (old) old.sec = speech[i][0] - old.start
    else pauses.push({ after, start, sec })
  }
  const cuts = [-1, ...pauses.map((p) => p.after), ws.length - 1]
  const run = Math.max(...cuts.slice(1).map((c, i) => c - cuts[i]))
  const span = last - first
  return { onset: first, span, pauses, run, wpm: span > 0.5 ? Math.round((ws.length / span) * 60) : 0 }
}

/** 光看词的时间，停顿前面有几个词：看每个词落在停顿前面多，还是后面多 */
export function before(ws: TimedWord[], [from, to]: Span): number {
  let n = 0
  for (const w of ws) {
    const a = Math.max(0, from - w.start), b = Math.max(0, w.end - to)
    if (a || b ? a > b : w.start - from < to - w.end) n++
    else break
  }
  return n
}

/**
 * 更准的办法：把停顿以后的声音换成安静，再问一遍听写模型，看话在哪个词后面断掉。
 * 词的时间是估的，停顿后面那个词常被估成从停顿一开始就起头，差一个词很常见。
 *
 * drop  换成安静以后，每个词变得有多不像（对数，0 是没变）。停顿以前的词几乎不变
 * end   话在每个词前面就说完了，有多像（对数，比 drop 多最后一个）
 * count 每一格算几个词
 * guess 按词的时间估的个数。差一个词以内不扣分，再远每个词扣 1：长录音里靠它不跑偏
 */
export function stopped(drop: number[], end: number[], count: number[], guess: number): number {
  let n = 0, sum = 0, most = -Infinity, best = 0
  end.forEach((e, k) => {
    const v = sum + e - Math.max(0, Math.abs(n - guess) - 1)
    if (v > most) { most = v; best = n }
    if (k < drop.length) { sum += drop[k]; n += count[k] }
  })
  return best
}

/** 认准了停顿前面有 n 个词，把估歪的时间挪回停顿两边 */
export function settle(ws: TimedWord[], n: number, [from, to]: Span) {
  ws.forEach((w, i) => {
    if (i < n) { w.end = Math.min(w.end, from); w.start = Math.max(0, Math.min(w.start, w.end - 0.02)) }
    else { w.start = Math.max(w.start, to); w.end = Math.max(w.end, w.start + 0.02) }
  })
}
