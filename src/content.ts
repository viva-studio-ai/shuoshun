import repeatJson from '../content/repeat.json'
import interviewJson from '../content/interview.json'

export interface RepeatSet {
  id: string; title: string; titleEn: string; level: number; voice: string; icon: string
  scene: string; sceneZh: string
  items: { text: string; icon: string }[]
}
export interface InterviewSet {
  id: string; title: string; titleEn: string; voice: string; icon: string
  scene: string; sceneZh: string
  questions: { text: string; gist: string }[]
}

export const repeatSets = repeatJson as RepeatSet[]
export const interviewSets = interviewJson as InterviewSet[]
export const repeatSet = (id: string) => repeatSets.find((s) => s.id === id)
export const interviewSet = (id: string) => interviewSets.find((s) => s.id === id)

/** 配音文件；n 是 'scene' 或从 1 数的第几句 */
export const voiceUrl = (kind: 'repeat' | 'interview', id: string, n: number | 'scene') => `${import.meta.env.BASE_URL}audio/${kind}/${id}/${n}.mp3`

/** 官方每句给 8 到 12 秒，句子越长给得越多 */
export const secondsFor = (text: string) => { const n = text.split(/\s+/).length; return n <= 7 ? 8 : n <= 11 ? 10 : 12 }
/** 官方面试每问 45 秒 */
export const ANSWER_SECONDS = 45
