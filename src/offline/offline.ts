// 网页这边：请出后台缓存程序，听写模型装好以后，把网页和配音也存下来。
import { useSyncExternalStore } from 'react'
import { ear } from '../asr/client.ts'

/** no 没存（浏览器不支持、或者还没轮到），busy 正在存，yes 断网也能练了 */
export type Kept = 'no' | 'busy' | 'yes'
let kept: Kept = 'no'
const subs = new Set<() => void>()
export const useKept = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => kept)

export async function keepOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  // 占一把锁，名字是这一版主程序的网址，网页关了才放。后台清旧文件时看见锁，就知道这一版还有人开着
  void navigator.locks?.request(import.meta.url, { mode: 'shared' }, () => new Promise(() => {})).catch(() => {})
  // 头一次打开时网页还没归它管，听写只能用一个线程。趁人还没开始，等它接手后重开一次
  if (!self.crossOriginIsolated && !sw.controller) {
    sw.addEventListener('controllerchange', () => {
      if (ear.state.at !== 'idle' || location.hash.length > 2 || sessionStorage.getItem('shuoshun.reopened')) return
      sessionStorage.setItem('shuoshun.reopened', '1')
      location.reload()
    }, { once: true })
  }
  sw.addEventListener('message', (e: MessageEvent<Kept>) => { kept = e.data; subs.forEach((f) => f()) })
  try { await sw.register('./sw.js', { updateViaCache: 'none' }) }
  catch (x) { console.warn('这里没法离线用（局域网试用时证书不受信任就会这样）：', x); return }
  const keep = async () => { if (ear.state.at === 'ready') (await sw.ready).active?.postMessage('keep') }
  ear.subscribe(() => void keep())
  sw.addEventListener('controllerchange', () => void keep()) // 网站发了新版，把新的也存下来
  void keep()
}
