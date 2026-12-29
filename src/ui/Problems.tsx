import { useState } from 'react'
import type { Lost, MicError } from '../audio/engine.ts'
import { useTrouble, type Run } from '../store/db.ts'
import { hearing, transcribe } from '../store/transcribe.ts'
import { useEar } from './hooks.ts'
import { Icon } from './Icon.tsx'

const ipad = () => /iPad|iPhone|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1

/** 麦克风打不开时，说清楚怎么办 */
export function MicHelp({ error }: { error: MicError }) {
  switch (error.kind) {
    case 'denied':
      return ipad()
        ? <>麦克风被关掉了。点网址栏左边的小图标，进「网站设置」，把麦克风改成「允许」，再回来点开始。</>
        : <>麦克风被关掉了。点网址栏左边的小图标，把麦克风改成「允许」，刷新一下再开始。</>
    case 'missing': return <>没找到麦克风。插上耳机或麦克风再试。</>
    case 'insecure': return <>这个网址不是 https 开头，浏览器不让用麦克风。</>
    default: return <>麦克风没打开成。关掉别的正在录音的应用，再试一次。</>
  }
}

/** 练到一半断了，说清楚是怎么回事 */
export function Broken({ what, why }: { what: string; why?: Lost | 'ear' }) {
  const [title, sub] = {
    away: ['刚才离开了一下', `来电话、锁屏或者切到别处，录音就断了。${what}要重新来。`],
    mic: ['麦克风断开了', '看看耳机是不是松了，或者别的应用占着麦克风，再来一遍。'],
    ear: [`${what}没听写出来`, '录音存好了，不用重说。再试一次，或者先往下走，做完了还能补。'],
    none: [`${what}没弄成`, '多半是网络断了一下，再来一遍就好。'],
  }[why ?? 'none']
  return <div className="stage-mid"><div className="orb"><Icon name="warning" /></div><p className="say">{title}</p><p className="say-sub">{sub}</p></div>
}

/** 有东西没存进浏览器，关掉网页就没了，得让人知道 */
export function NotSaved() {
  const t = useTrouble()
  if (!t) return null
  return (
    <div className="notice" role="status"><Icon name="warning" /><div>刚才的录音和成绩还没存进浏览器，现在关掉网页就没了。
      <small>{t === 'full' ? '这台设备留给网页的空间满了。去「记录」里删掉几条旧的，会自动再存一次。' : t === 'slow' ? '浏览器这会儿存得慢，存好了这条提示就没了。' : '浏览器这会儿存不进去，过一会儿会自己再试，存好了这条提示就没了。要是开着无痕模式，下次换成普通窗口。'}</small></div></div>
  )
}

/** 录下来了、还没听写的，一次补完 */
export function Todo({ run }: { run: Run }) {
  const model = useEar()
  const [failed, setFailed] = useState(false)
  const n = run.todo?.length ?? 0
  if (!n) return null
  const busy = run.todo!.some((t) => hearing(t.clip))
  const go = async () => {
    setFailed(false)
    const all = await Promise.allSettled(run.todo!.map((t) => transcribe(run, t.i, t.clip)))
    setFailed(all.some((x) => x.status === 'rejected'))
  }
  return (
    <div className="notice" role="status"><Icon name="ear" /><div>有 {n} 段录下来了，还没听写。
      <small>{!busy ? (failed ? '还是没成。连上网，过一会儿再试；录音一直都在。' : '录音都在，补一下就有结果。') : model.at === 'loading' ? '听写模型还在下载，下好了会自己补上。' : '正在听写，好一段出一段。'}</small>
      {!busy && <button className="btn pine small" style={{ marginTop: 12 }} onClick={() => void go()}>{failed ? '再试一次' : '现在听写'}</button>}</div></div>
  )
}
