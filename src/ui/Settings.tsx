import { useState } from 'react'
import { ear, MEGABYTES } from '../asr/client.ts'
import { useKept } from '../offline/offline.ts'
import { clearAll } from '../store/db.ts'
import { change, useSettings } from '../store/settings.ts'

export function SettingsBox({ onClose }: { onClose: () => void }) {
  const s = useSettings(), kept = useKept()
  const [asking, setAsking] = useState(false)
  const [cleared, setCleared] = useState<boolean>()
  return (
    <div className="veil" onClick={onClose}>
      <div className="box light" role="dialog" aria-label="设置" onClick={(e) => e.stopPropagation()}>
        <h2>设置</h2>
        <button className="opt" role="switch" aria-checked={s.each} onClick={() => change({ each: !s.each })}>
          <span className="grow">复述时，每句说完就看结果<small>关掉就跟考试一样，七句连着做完再看。</small></span>
          <span className={`switch ${s.each ? 'on' : ''}`} />
        </button>
        <div className="opt">
          <span className="grow">听写模型<small>标准版听得更准，{MEGABYTES.base} 兆。手机或平板比较旧、等得久，可以换轻快版，{MEGABYTES.tiny} 兆。</small></span>
          <span className="pick">
            {(['base', 'tiny'] as const).map((k) => <button key={k} className={s.size === k ? 'on' : ''} onClick={() => { change({ size: k }); ear.load(k) }}>{k === 'base' ? '标准' : '轻快'}</button>)}
          </span>
        </div>
        {kept !== 'no' && (
          <div className="opt">
            <span className="grow">断网也能练<small>网页、配音和听写模型都存在这台设备上。</small></span>
            <span className="muted">{kept === 'yes' ? '存好了' : '正在存'}</span>
          </div>
        )}
        <div className="opt">
          <span className="grow">练习记录<small>录音和成绩都只存在这台设备的浏览器里。</small></span>
          {cleared ? <span className="muted">已清空</span>
            : asking ? <button className="btn coral small" onClick={async () => setCleared(await clearAll())}>{cleared === false ? '没删成，再试一次' : '确定全删'}</button>
              : <button className="btn edge small" onClick={() => setAsking(true)}>清空</button>}
        </div>
        <a className="opt" href="./licenses.txt" target="_blank" rel="noopener"><span className="grow">用到的别人的东西<small>程序、字体、图标、听写模型，和它们的授权原文。</small></span><span className="muted">打开</span></a>
        <button className="btn pine" style={{ width: '100%', marginTop: 14 }} onClick={onClose}>好了</button>
      </div>
    </div>
  )
}
