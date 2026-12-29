import { describe, expect, it } from 'vitest'
import { align, rescue } from '../src/core/align.ts'
import { scoreRepeat } from '../src/core/score.ts'
import { words, wordsIn } from '../src/core/text.ts'

const S = 'The clean aprons hang behind the door.'
const show = (ref: string, hyp: string) => {
  const a = align(ref, hyp)
  return {
    ref: a.ref.filter((x) => x.status !== 'ok').map((x) => `${x.raw}:${x.status}${x.heard ? '=' + x.heard : ''}`),
    extra: a.extras.map((e) => `${e.raw}:${e.kind}`),
    moved: a.moved,
    score: scoreRepeat(a).score,
  }
}
const clean = { ref: [], extra: [], moved: 0, score: 5 }

describe('写法不同、说的一样，都算对', () => {
  it.each([
    [S, 'the clean aprons hang behind the door'],
    ["We don't have an elevator.", 'We do not have an elevator'],
    ["If it isn't ready, let's wait.", 'If it is not ready, let us wait.'],
    ['Quiet hours begin at ten, after nine.', 'Quiet hours begin at 10 after 9.'],
    ['Count to five.', 'Count two 5.'],
    ['The bookstore is open.', 'The book store is open.'],
    ['Put it in the notebook.', 'Put it in the note book'],
    ['Their color looks different.', 'There colour looks different.'],
    ['Keep one hand free.', 'Keep 1 hand free.'],
    ['River clean-up starts now.', 'River cleanup starts now.'],
    // 数字
    ['We need twenty-one chairs.', 'We need 21 chairs.'],
    ['It holds one hundred people.', 'It holds 100 people.'],
    ['It holds a hundred people.', 'It holds 100 people.'],
    ['There are a hundred and five steps.', 'There are 105 steps.'],
    ['The tour costs two thousand five hundred dollars.', 'The tour costs $2,500.'],
    ['The tour costs five dollars.', 'The tour costs $5.'],
    ['Meet me at three thirty.', 'Meet me at 3:30.'],
    ['Meet me at three oh five.', 'Meet me at 3:05.'],
    ["Come at nine o'clock.", "Come at 9 o'clock."],
    ['It was built in nineteen eighty-four.', 'It was built in 1984.'],
    ['Go to the second floor.', 'Go to the 2nd floor.'],
    ['It is on the twenty-first floor.', 'It is on the 21st floor.'],
    ['About half, or fifty percent, are gone.', 'About half, or 50%, are gone.'],
    ['The first train leaves at ten.', 'The first train leaves at 10.'],
    // 缩写有两种意思
    ["I'd already left.", 'I had already left.'],
    ["I'd like some tea.", 'I would like some tea.'],
    ["He's finished the work.", 'He has finished the work.'],
    ["It's been a long day.", 'It has been a long day.'],
    ["It's almost ready.", 'Its almost ready.'],
    ['Leave your coat here.', "Leave you're coat here."],
  ])('%s ← %s', (ref, hyp) => expect(show(ref, hyp)).toEqual(clean))
})

describe('说漏、说错、多说', () => {
  it('漏一个小词是 4 分', () => expect(show(S, 'clean aprons hang behind the door')).toMatchObject({ ref: ['The:miss'], score: 4 }))
  it('漏一个 the，标的是对的那个', () => expect(show(S, 'The clean aprons hang behind door')).toMatchObject({ ref: ['the:miss'], score: 4 }))
  it('少了复数的 s 是词尾问题', () => expect(show(S, 'The clean apron hang behind the door')).toMatchObject({ ref: ['aprons:form=apron'], score: 4 }))
  it('过去式说成原形', () => expect(show('Write down what you fixed and saw.', 'Write down what you fix and see')).toMatchObject({ ref: ['fixed:form=fix', 'saw.:form=see'] }))
  it('介词换了', () => expect(show(S, 'The clean aprons hang on the door')).toMatchObject({ ref: ['behind:swap=on'], score: 4 }))
  it('实词换了是 3 分', () => expect(show(S, 'The clean towels hang behind the door')).toMatchObject({ ref: ['aprons:swap=towels'], score: 3 }))
  it('短句漏实词是 3 分，长句漏一个还是 4 分', () => {
    expect(show(S, 'The aprons hang behind the door').score).toBe(3)
    expect(show('Check the date on every carton and throw out the old ones.', 'Check the date on every carton and throw out the ones').score).toBe(4)
  })
  it('多说一个词', () => expect(show(S, 'The clean aprons always hang behind the door')).toMatchObject({ ref: [], extra: ['always:extra'] }))
  it('后半句没说出来是 2 分', () => expect(show('Check the date on every carton and throw out the old ones.', 'Check the date on every').score).toBe(2))
  it('只说出一两个词是 1 分', () => expect(show('Check the date on every carton and throw out the old ones.', 'Check something').score).toBe(1))
  it('只碰上几个小词是 1 分', () => expect(show('Check the date on every carton and throw out the old ones.', 'The cat on the hill and the dog').score).toBe(1))
  it('完全不相干是 0 分', () => expect(show(S, "I don't know").score).toBe(0))
  it('没说话是 0 分', () => expect(show(S, '').score).toBe(0))
  it('两个词换了位置', () => expect(show('Water the roots, not the leaves.', 'Water the leaves, not the roots.')).toMatchObject({ ref: ['roots,:moved', 'leaves.:moved'], moved: 1, score: 4 }))
  it('一个词挪了地方', () => expect(show('Read the weather slowly.', 'Slowly read the weather')).toMatchObject({ ref: ['slowly.:moved'], extra: [], score: 4 }))
})

describe('重说', () => {
  it('重说半句，说全了，4 分', () => expect(show(S, 'The clean the clean aprons hang behind the door')).toMatchObject({ ref: [], extra: ['The:again', 'clean:again'], score: 4 }))
  it('叠了一个词', () => expect(show(S, 'The the clean aprons hang behind the door')).toMatchObject({ ref: [], extra: ['The:again'], score: 4 }))
  it('半个词重起', () => expect(show(S, 'The clean apr aprons hang behind the door')).toMatchObject({ ref: [], extra: ['apr:again'], score: 4 }))
  it.each([[2, 3], [3, 6], [20, 57]])('整句说了 %i 遍', (n, extra) => {
    const r = show('Go home now.', Array(n).fill('go home now').join(' '))
    expect(r).toMatchObject({ ref: [], score: 4 })
    expect(r.extra.filter((x) => x.endsWith(':again'))).toHaveLength(extra)
  })
  it('每遍说到的地方不一样', () => expect(show(S, 'The the clean the clean aprons the clean aprons hang behind the door').extra.every((x) => x.endsWith(':again'))).toBe(true))
  it('说完了又补一遍前半句', () => expect(show('Go home now.', 'Go home now go home')).toMatchObject({ ref: [], extra: ['go:again', 'home:again'], score: 4 }))
  it('中间夹着嗯，也算重说', () => expect(show(S, 'The clean um the clean aprons hang behind the door').extra.sort()).toEqual(['The:again', 'clean:again', 'um:filler']))
  it('多说的词和别处重了一个 the，不算重说', () => expect(show(S, 'The clean aprons and the towels hang behind the door').extra).toEqual(['and:extra', 'the:extra', 'towels:extra']))
  it('嗯啊不算多说', () => expect(show(S, 'The clean um aprons hang behind the door')).toMatchObject({ ref: [], extra: ['um:filler'], score: 5 }))
})

describe('反过来问', () => {
  /** 每个词的 [有声音时差多少, 没声音时差多少]，没写的是一听就对；gain 是有声音以后每个词多信了多少 */
  const clues = (n: number, at: Record<number, [number, number]>, gain = 3) => Array.from({ length: n }, (_, i) => ({ gap: at[i]?.[0] ?? 0, mute: at[i]?.[1] ?? 0, gain }))
  const hyp = 'The clean a prince hang behind the door'
  it('录音里明明像，就当说对了，旁边听出来的碎词一起去掉', () => {
    const a = rescue(align(S, hyp), clues(7, { 2: [1.2, 8] }))
    expect(a.ref.every((x) => x.status === 'ok')).toBe(true)
    expect(a.extras).toEqual([])
  })
  it('有点像，标成没听清，不扣分', () => {
    const a = rescue(align(S, hyp), clues(7, { 2: [4.5, 8] }))
    expect(a.ref[2].status).toBe('unsure')
    expect(scoreRepeat(a).score).toBe(5)
  })
  it('后半句没说：中间几个词模型顺着猜得到，也不能算说了', () => {
    const ref = 'If the bread arrives late, call the bakery and ask for the driver.'
    const a = rescue(align(ref, 'If the bread arrives late, call the bakery.'), clues(13, { 8: [9, 9], 9: [4, 5], 10: [0.4, 0.9], 11: [0.2, 0.1], 12: [7, 7] }))
    expect(a.ref.slice(8).map((x) => x.status)).toEqual(['miss', 'miss', 'miss', 'miss', 'miss'])
    expect(scoreRepeat(a)).toMatchObject({ score: 2, why: expect.arrayContaining(['后半句没说出来']) })
  })
  it('旁边的词说坏了，自己说对了的不受连累', () => {
    const ref = 'His inner strength gave him hope.', hyp = 'His in a strain gave him hope'
    const a = rescue(align(ref, hyp), clues(6, { 1: [9, 9], 2: [0, 6.6] }))
    expect(a.ref.map((x) => x.status)).toEqual(['ok', 'swap', 'ok', 'ok', 'ok', 'ok'])
    // 没声音也一样像，就是猜的，跟着旁边一起算
    const b = rescue(align(ref, hyp), clues(6, { 1: [9, 9], 2: [0, 0.5] }))
    expect(b.ref[2].status).toBe('swap')
  })
  it('说的是另一句话：一个个词都猜得到，也不能算说了', () => {
    const a = align('Leave your boots by the stove.', 'My sister sings on Sundays'), each = Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [i, [1, 6]])) as Record<number, [number, number]>
    expect(scoreRepeat(rescue(a, clues(6, each, 0.1))).score).toBe(0)
    // 整句都像，才是听写听错了
    expect(scoreRepeat(rescue(a, clues(6, each, 1))).score).toBe(5)
  })
  it('一点不像，照样算错', () => {
    const a = rescue(align(S, 'The clean towels hang behind the door'), clues(7, { 2: [9, 9] }))
    expect(a.ref[2]).toMatchObject({ status: 'swap', heard: 'towels' })
  })
})

it('切词：标点跟着词走，缩写拆开比', () => {
  expect(words("Don't lean on it — it's new.").map((w) => [w.raw, w.keys.join('+')])).toEqual([
    ["Don't", 'do+not'], ['lean', 'lean'], ['on', 'on'], ['it—', 'it'], ["it's", "it+'s"], ['new.', 'new'],
  ])
  expect(words("the owner's key")[1].keys).toEqual(['owners'])
})

it('切成几截再切词，和整句切词对得上号', () => {
  for (const s of ['It costs one hundred and five dollars — really.', 'We need a hundred and twenty chairs and two tables.', "Don't lean on it."]) {
    expect(wordsIn(s.split(/(?= )/)).flat().length).toBe(words(s).length)
  }
  expect(wordsIn(['one', ' hundred', ' and', ' five', ' and', ' six']).map((w) => w.length)).toEqual([1, 1, 0, 1, 1, 1])
})
