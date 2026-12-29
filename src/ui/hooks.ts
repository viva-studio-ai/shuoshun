import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ear } from '../asr/client.ts'
import { Engine } from '../audio/engine.ts'
import { clip } from '../store/db.ts'

export const useEar = () => useSyncExternalStore(ear.subscribe, ear.snapshot)

export function useNarrow(px = 640) {
  const q = `(max-width: ${px}px)`
  return useSyncExternalStore((f) => { const m = matchMedia(q); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, () => matchMedia(q).matches)
}

/**
 * 看结果时放声音用的。练习台上借用正在用的那个声音通道，别处第一次点的时候自己开一个。
 * playing 是正在放的那段的名字，time 是放到第几秒。
 */
export function usePlayer(borrowed?: Engine | null) {
  const own = useRef<Engine | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  const [time, setTime] = useState(0)
  const turn = useRef(0)
  useEffect(() => () => { turn.current++; own.current?.close(); own.current = null }, [])

  const stop = useCallback(() => { turn.current++; borrowed?.stop(); own.current?.stop(); setPlaying(null) }, [borrowed])
  /** what：配音网址，或者 'clip:录音的名字' */
  const play = useCallback(async (what: string, from = 0, to?: number) => {
    const me = ++turn.current
    try {
      // 来过电话以后，旧的声音通道可能叫不醒了，换个新的
      const lent = borrowed?.alive ? borrowed : undefined
      if (!lent && !own.current?.alive) { own.current?.close(); own.current = await Engine.open(false) }
      const eng = lent ?? own.current!
      if (me !== turn.current) return
      let src: string | AudioBuffer = what
      if (what.startsWith('clip:')) {
        const b = await clip(what.slice(5))
        if (!b) return
        src = await eng.decode(b)
      }
      if (me !== turn.current) return
      setTime(from); setPlaying(what)
      await eng.play(src, { from, to, onTime: (t) => { if (me === turn.current) setTime(t) } })
    } catch (x) {
      console.warn('没放出来，再点一次会换个新通道', x)
    } finally {
      if (me === turn.current) setPlaying(null)
    }
  }, [borrowed])
  return { playing, time, play, stop }
}
