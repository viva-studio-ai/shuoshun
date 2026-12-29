import { useSyncExternalStore } from 'react'
import type { Size } from '../asr/client.ts'

export interface Settings {
  /** 每句说完就看结果；关掉就像考试一样一口气做完 */
  each: boolean
  size: Size
}
const KEY = 'shuoshun.settings'
const first: Settings = { each: true, size: 'base' }
let now: Settings = first
try { now = { ...first, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { /* 存坏了就用默认的 */ }
const subs = new Set<() => void>()

export const settings = () => now
export function change(p: Partial<Settings>) {
  now = { ...now, ...p }
  try { localStorage.setItem(KEY, JSON.stringify(now)) } catch { /* 无痕模式存不了，这次有效就行 */ }
  subs.forEach((f) => f())
}
export const useSettings = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => now)
