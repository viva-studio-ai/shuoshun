import { useEffect, useState, useSyncExternalStore } from 'react'
import { interviewSet, repeatSet } from './content.ts'
import { History } from './screens/History.tsx'
import { Home } from './screens/Home.tsx'
import { Interview } from './screens/Interview.tsx'
import { InterviewReport } from './screens/InterviewReport.tsx'
import { Repeat } from './screens/Repeat.tsx'
import { RepeatReport } from './screens/RepeatReport.tsx'
import { getRun, type Run } from './store/db.ts'

const useHash = () => useSyncExternalStore((f) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, () => location.hash)
const go = (h: string) => { location.hash = h }

export function App() {
  const hash = useHash()
  const [, where = '', id = ''] = hash.split('/')
  const [round, setRound] = useState(0) // 同一套再练一遍时，让页面从头来
  useEffect(() => { scrollTo(0, 0) }, [hash])
  const home = () => go('#/')

  if (where === 'repeat') {
    const set = repeatSet(id)
    if (set) return <Repeat key={id + round} set={set} onExit={home} onDone={(r) => go(`#/done/${r.id}`)} />
  }
  if (where === 'interview') {
    const set = interviewSet(id)
    if (set) return <Interview key={id + round} set={set} onExit={home} onDone={(r) => go(`#/done/${r.id}`)} />
  }
  if (where === 'history' && !id) return <History onBack={home} />
  if (where === 'done' || where === 'history') return <Report key={id} id={id} onBack={() => go(where === 'history' ? '#/history' : '#/')} onAgain={(r) => { setRound((n) => n + 1); go(`#/${r.kind}/${r.set}`) }} />
  return <Home />
}

function Report({ id, onBack, onAgain }: { id: string; onBack: () => void; onAgain: (r: Run) => void }) {
  const [run, setRun] = useState<Run | null | undefined>(undefined)
  useEffect(() => { void getRun(id).then((r) => setRun(r ?? null)) }, [id])
  useEffect(() => { if (run === null) onBack() }, [run, onBack])
  if (!run) return <main className="page" />
  return run.kind === 'repeat'
    ? <RepeatReport run={run} onBack={onBack} onAgain={() => onAgain(run)} />
    : <InterviewReport run={run} onBack={onBack} onAgain={() => onAgain(run)} />
}
