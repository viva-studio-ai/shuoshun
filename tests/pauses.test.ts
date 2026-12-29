import { expect, it } from 'vitest'
import { flow, settle, stopped, type TimedWord } from '../src/core/pauses.ts'

const w = (s: string): TimedWord[] => s.split(' ').map((x) => { const [raw, a, b] = x.split('/'); return { raw, start: +a, end: +b } })
const WS = w('The/0.3/0.5 departure/0.5/1.1 board/1.1/1.5 lists/2.9/3.3 routes/3.3/3.9')

it('停顿落在对的词缝里，长度按人声算', () => {
  const f = flow(WS, [[0.3, 1.5], [2.8, 3.9]], 0.5)
  expect(f.pauses).toEqual([{ after: 2, start: 1.5, sec: expect.closeTo(1.3, 5) }])
  expect(f.run).toBe(3)
  expect(f.onset).toBe(0.3)
  expect(f.wpm).toBe(Math.round((5 / 3.6) * 60))
})
it('词的时间偏了一点，停顿还是对得上', () => {
  const late = w('The/0.3/0.5 departure/0.5/1.1 board/1.1/2.6 lists/2.6/3.3 routes/3.3/3.9')
  expect(flow(late, [[0.3, 1.5], [2.8, 3.9]], 0.5).pauses[0].after).toBe(2)
})
it('停顿后面的词被估得太早，横跨了整段停顿', () => {
  const early = w('Fill/0.1/0.4 the/0.4/0.5 kettle/0.5/1.0 before/1.0/2.8 you/2.8/2.9 do/2.9/3.1')
  expect(flow(early, [[0.1, 1.1], [2.4, 3.2]], 0.5).pauses[0].after).toBe(2)
})
it('短的换气不算', () => expect(flow(WS, [[0.3, 1.5], [1.8, 3.9]], 0.5).pauses).toEqual([]))
it('没有声音', () => expect(flow([], [], 0.5)).toEqual({ onset: 0, span: 0, pauses: [], wpm: 0, run: 0 }))
it('认准停在哪以后，把估歪的词挪到停顿两边', () => {
  const ws = w('Fill/0.1/0.4 the/0.4/0.5 kettle/0.5/1.0 before/1.0/2.9 you/2.9/3.0')
  settle(ws, 3, [1.1, 2.4])
  expect(ws.map((x) => [x.start, x.end])).toEqual([[0.1, 0.4], [0.4, 0.5], [0.5, 1.0], [2.4, 2.9], [2.9, 3.0]])
  const late = w('We/0.1/0.3 fold/0.3/1.9 them/1.9/2.2')
  settle(late, 2, [0.8, 1.8])
  expect(late.map((x) => [x.start, x.end])).toEqual([[0.1, 0.3], [0.3, 0.8], [1.9, 2.2]])
  expect(flow(late, [[0.1, 0.8], [1.8, 2.2]], 0.5).pauses[0].after).toBe(1)
})
it('停在哪个词后面：看换成安静以后哪里断掉', () => {
  // Fill the kettle | before you do：停顿以后的词一下子变得不像
  const drop = [0, -0.1, 0, -9, -6, -7]
  expect(stopped(drop, [-12, -9, -8, -0.2, -3, -4, -0.1], [1, 1, 1, 1, 1, 1], 4)).toBe(3)
  // 一格是两个词（check-in）时，数的是词
  expect(stopped([0, 0, -8], [-9, -9, -0.1, -5], [1, 2, 1], 3)).toBe(3)
  // 长录音里，前面某个词后面也有点像说完了，但离估的时间太远
  expect(stopped([0, 0, -1, -1, -1, -1, 0, -9], [-9, -9, -2, -9, -9, -9, -9, -0.1, -9], [1, 1, 1, 1, 1, 1, 1, 1], 7)).toBe(7)
})
