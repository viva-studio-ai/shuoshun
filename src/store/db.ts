// 练习记录，全在浏览器自己的数据库里，不上传。
import { useSyncExternalStore } from 'react'
import type { Heard } from '../asr/listen.ts'
import type { Alignment } from '../core/align.ts'
import type { Flow } from '../core/pauses.ts'
import type { RepeatScore } from '../core/score.ts'

export interface Attempt { heard: Heard; a: Alignment; score: RepeatScore; flow: Flow; clip: string }
export interface Answer { heard: Heard; flow: Flow; clip: string }
interface Base {
  id: string; set: string; at: number
  /** 录下来了、还没听写出来的：第几句，录音叫什么。听写出错或者半路关掉网页，都能回头再补 */
  todo?: { i: number; clip: string }[]
}
export interface RepeatRun extends Base { kind: 'repeat'; /** 每句说过的几遍，第一遍在最前 */ tries: Attempt[][] }
export interface InterviewRun extends Base { kind: 'interview'; answers: (Answer | null)[] }
export type Run = RepeatRun | InterviewRun

let opening: Promise<IDBDatabase> | undefined
const db = () => (opening ??= new Promise((ok, no) => {
  const r = indexedDB.open('shuoshun', 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('runs', { keyPath: 'id' }); r.result.createObjectStore('clips') }
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
}))
/** 一次做完，要么全成，要么全不成。先来的先做，后来的排着 */
async function tx<T>(mode: IDBTransactionMode, f: (runs: IDBObjectStore, clips: IDBObjectStore) => IDBRequest<T> | void, retry = true): Promise<T | undefined> {
  const mine = db()
  try {
    const d = await mine
    return await new Promise((ok, no) => {
      const t = d.transaction(['runs', 'clips'], mode)
      let r: IDBRequest<T> | void
      t.oncomplete = () => ok(r?.result)
      t.onabort = () => no(t.error)
      try { r = f(t.objectStore('runs'), t.objectStore('clips')) } catch (x) { no(x); t.abort() }
    })
  } catch (x) {
    if (!retry || isFull(x)) throw x
    // 平板睡久了，和数据库的连接会断，重开一个再试
    if (opening === mine) { opening = undefined; void mine.then((d) => d.close(), () => {}) }
    return tx(mode, f, false)
  }
}
const isFull = (x: unknown) => (x as DOMException | null)?.name === 'QuotaExceededError'

// 存不下不该打断练习，先放在内存里，同时告诉人一声：关掉网页就没了
const memory = {
  runs: new Map<string, Run>(),
  /** 还没写进数据库的录音。null 是不要了、还没删掉的 */
  clips: new Map<string, ArrayBuffer | null>(),
}
/** 哪次练习没存进浏览器，为什么：full 空间满了，stuck 存不进去，slow 还在存、存得很慢 */
const unsaved = new Map<string, 'full' | 'stuck' | 'slow'>()
/** 删掉了的。后台还在收尾、还在听写，完了别又给存回来 */
const gone = new Set<string>()
/** 这个网页里开始过的。全清空的时候，刚说完、还没来得及存的也要一起作废 */
const started = new Set<string>()
/** 确实进过数据库的：live 开始时登过记，stored 存过了。后来又没了，就是在别的标签页里删掉、清空了，不能再写回去 */
const seen = new Map<string, 'live' | 'stored'>()
const live = (id: string) => `live/${id}`
/** 开始一次练习。先在录音那张表里登个记，第一次存的时候换成真的记录 */
export function newId(kind: 'r' | 'i') {
  const id = kind + Date.now()
  started.add(id)
  tx('readwrite', (_, clips) => clips.put(1, live(id))).then(() => { if (!seen.has(id)) seen.set(id, 'live') }, () => {}) // 登不上也照样练，只是少一道保险
  return id
}
function drop(id: string) {
  gone.add(id); memory.runs.delete(id); unsaved.delete(id)
  for (const k of [...memory.clips.keys()]) if (k.startsWith(`${id}/`)) memory.clips.delete(k)
}

const subs = new Set<() => void>()
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
const tell = () => subs.forEach((f) => f())
export const useTrouble = () => useSyncExternalStore(sub, () => [...unsaved.values()].at(-1))
/** 记录有变动就加一。报告开着的时候，后面听写好的补进来，它就知道要重画 */
let changes = 0
export const useChanges = () => useSyncExternalStore(sub, () => changes)
export function changed() { changes++; tell() }

/**
 * 写进数据库。还没存的录音跟着这次练习一起写，要么都在，要么都不在：
 * 记着「还没听写」的，一定有录音可补；存着的录音，一定有主。
 * 录音占地方，成绩很小。空间满了就先只存成绩，录音等腾出地方再带上。
 */
async function write(run: Run, all = unsaved.get(run.id) !== 'full') {
  let mine: [string, ArrayBuffer | null][] = []
  try {
    await tx('readwrite', (runs, clips) => {
      const old = runs.getKey(run.id), begun = clips.getKey(live(run.id))
      begun.onsuccess = () => {
        if (seen.has(run.id) && old.result === undefined && begun.result === undefined) drop(run.id)
        if (gone.has(run.id)) return
        clips.delete(live(run.id))
        if (!all) { runs.put({ ...run, todo: run.todo?.filter((t) => !memory.clips.has(t.clip)) }); return }
        mine = [...memory.clips].filter(([k]) => k.startsWith(`${run.id}/`))
        for (const [k, wav] of mine) { if (wav) clips.put(wav, k); else clips.delete(k) }
        runs.put(run)
      }
    })
    if (!gone.has(run.id)) seen.set(run.id, 'stored')
    for (const [k, wav] of mine) if (memory.clips.get(k) === wav) memory.clips.delete(k) // 存好了就不在内存里再留一份
    // 后面还有录音排着没写完，提示先别撤
    if (all && ![...memory.clips.keys()].some((k) => k.startsWith(`${run.id}/`))) unsaved.delete(run.id)
  } catch (x) {
    if (gone.has(run.id)) return
    console.warn('记录没存下来', x)
    unsaved.set(run.id, isFull(x) ? 'full' : 'stuck')
    clearTimeout(later)
    later = window.setTimeout(() => void again(), 30_000)
    if (all && isFull(x)) return write(run, false)
  }
  tell()
}
let later = 0
/** 把没存下的再存一次。删掉一些、腾出地方以后马上叫它，平时隔一会儿也自己试 */
async function again() { for (const id of [...unsaved.keys()]) { const r = memory.runs.get(id); if (r) await write(r, true) } }

/** 一段录音，跟着下一次 saveRun 一起存。给 null 就是不要了 */
export function setClip(key: string, wav: ArrayBuffer | null) { memory.clips.set(key, wav) }
/** 存好了、或者确定存不下，才回来。三秒还没存完，先挂上提示。半分钟都没存完就当它坏了，不再等，录音还在内存里 */
export async function saveRun(run: Run) {
  if (gone.has(run.id)) return
  memory.runs.set(run.id, run)
  changed()
  const slow = setTimeout(() => { if (!gone.has(run.id) && unsaved.get(run.id) !== 'full') { unsaved.set(run.id, 'slow'); tell() } }, 3000)
  await Promise.race([write(run), new Promise((ok) => setTimeout(ok, 30_000))])
  clearTimeout(slow)
}
/** 读不出来会报错，别当成没有这段录音 */
export async function clip(key: string): Promise<ArrayBuffer | undefined> {
  return memory.clips.get(key) ?? (await tx<ArrayBuffer | undefined>('readonly', (_, clips) => clips.get(key)))
}
export async function getRun(id: string): Promise<Run | undefined> {
  const had = memory.runs.get(id)
  if (had) return had
  const r = await tx<Run | undefined>('readonly', (runs) => runs.get(id)).catch(warn)
  if (r) { memory.runs.set(id, r); seen.set(id, 'stored') }
  return r
}
/** 读不出来会报错，别当成一条都没有 */
export async function allRuns(): Promise<Run[]> {
  const saved = (await tx<Run[]>('readonly', (runs) => runs.getAll())) ?? []
  const all = new Map(saved.map((r) => [r.id, r]))
  for (const [id, r] of memory.runs) if (all.has(id) || seen.get(id) !== 'stored') all.set(id, r) // 存过又没了的，是在别的标签页里删的
  return [...all.values()].sort((a, b) => b.at - a.at)
}
export async function removeRun({ id }: Run) {
  drop(id)
  // 录音按名字的开头删，不看记录里写了哪几段：正在存的那段排在前面，等它存完一起删掉
  await tx('readwrite', (runs, clips) => { clips.delete(IDBKeyRange.bound(`${id}/`, `${id}/\uffff`)); clips.delete(live(id)); return runs.delete(id) }).catch(warn)
  await again()
  tell()
}
/** 全删掉。没删成返回 false */
export async function clearAll(): Promise<boolean> {
  for (const id of [...started, ...memory.runs.keys()]) gone.add(id)
  memory.runs.clear(); memory.clips.clear(); unsaved.clear()
  tell()
  return tx('readwrite', (runs, clips) => { clips.clear(); return runs.clear() }).then(() => true, (x) => { warn(x); return false })
}
const warn = (x: unknown) => { console.warn('浏览器里的记录读写不了', x); return undefined }

/** 一句的估分：以第一遍为准，考试只有一次机会 */
export const repeatTotal = (r: RepeatRun) => r.tries.reduce((s, t) => s + (t[0]?.score.score ?? 0), 0)
