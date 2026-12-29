import { ear, MEGABYTES } from '../asr/client.ts'
import { useSettings } from '../store/settings.ts'
import { useEar } from './hooks.ts'

/** 听写模型的状态：没下、在下、好了、下不动 */
export function EarBar() {
  const s = useEar(), { size } = useSettings()
  const mb = MEGABYTES[size]
  if (s.at === 'ready') return null
  const pct = s.at === 'loading' ? Math.min(99, Math.round((s.loaded / (mb * 1e6)) * 100)) : 0
  return (
    <div className="ear wrap-pad">
      <div className="ear-in">
        <div className="grow">
          {s.at === 'idle' && <>第一次用要先下一个听写模型，{mb} 兆，只下这一次。</>}
          {s.at === 'loading' && <>正在准备听写模型 <span className="num">{pct}%</span>。你可以先开始练，结果等它好了就出来。<div className="track"><i style={{ width: `${pct}%` }} /></div></>}
          {s.at === 'failed' && <>听写模型没装上，多半是网络断了。再试还不行，就刷新一下网页。<small style={{ opacity: 0.7 }}>（{s.error.slice(0, 90)}）</small></>}
        </div>
        {s.at !== 'loading' && <button className="btn lime small" onClick={() => ear.load(size)}>{s.at === 'failed' ? '再试一次' : '现在下载'}</button>}
      </div>
    </div>
  )
}
