// 面试的内容和语法要懂英语的人（或大模型）来看。这里把文字稿和停顿整理好，
// 用户自己复制，贴给常用的聊天机器人。我们不替他发出去。
import type { Pause, TimedWord } from './pauses.ts'

/** 文字稿，长停顿写成 (1.8s) */
export function script(ws: TimedWord[], pauses: Pause[]): string {
  const at = new Map(pauses.map((p) => [p.after, p.sec]))
  return ws.map((w, i) => w.raw + (at.has(i) ? ` (${at.get(i)!.toFixed(1)}s)` : '')).join(' ')
}

export function brief(scene: string, qa: { question: string; words: TimedWord[]; pauses: Pause[]; seconds: number; wpm: number; /** 没有文字时写什么 */ none?: string }[]): string {
  const many = qa.length > 1
  return [
    `我在练英语口语面试：对方提问，我没有准备时间，每题最多说 45 秒。情境：${scene}`,
    `下面是题目和我回答的文字稿。文字稿是电脑听写的，个别词可能听错；(1.8s) 表示我在那里停了 1.8 秒。`,
    ...qa.map((x, i) => `\n${many ? `第 ${i + 1} 题` : '题目'}：${x.question}\n我的回答${x.words.length ? `（说了 ${Math.round(x.seconds)} 秒，每分钟 ${x.wpm} 个词）：${script(x.words, x.pauses)}` : `：（${x.none ?? '没有说话'}）`}`),
    `\n请用中文点评${many ? '，每题分开说' : ''}：`,
    '1. 有没有正面回答问题，展开得够不够。',
    '2. 最该改的三处语法或用词，写出我的原话和改过的说法。',
    '3. 停顿是不是停在了不该停的地方。',
    '4. 按 0 到 5 分估一个分，5 分是切题、展开充分、流畅、用词准确。',
    '5. 用我自己的意思，写一段 45 秒能说完的示范，难度只比我现在高一点。',
  ].join('\n')
}
