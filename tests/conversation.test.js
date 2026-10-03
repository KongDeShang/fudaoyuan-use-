import { describe, it, expect } from 'vitest'
import { toStoredMessages, loadMessages, MAX_MESSAGES } from '../src/renderer/src/utils/ai/conversation.js'

/**
 * 会话落盘（E2）。
 *
 * 这一层没有"算法"可测，测的是**边界**：哪些字段会出去、读回来会不会崩、
 * id 会不会撞车。这三件事任何一件错了，表现都很隐蔽 ——
 * 存错了是"磁盘上多了一份不该有的状态"，读错了是"新提问把旧消息顶掉"。
 */

const msg = (over = {}) => ({
  id: 1, role: 'user', content: '问一句', authority: '', note: '',
  time: '09:00', narration: 'none', refs: [], isHelp: false, question: '',
  ...over
})

describe('toStoredMessages：只放白名单字段', () => {
  it('临时态不会落盘（streaming 是模板状态，不是会话内容）', () => {
    const out = toStoredMessages([msg({ streaming: true, answer: { text: 'x' } })])
    expect(out[0].streaming).toBeUndefined()
    expect(out[0].answer).toBeUndefined()
  })

  it('该留的都留着（读回来要能画出原样，尤其是 refs 与 isHelp）', () => {
    const out = toStoredMessages([msg({
      role: 'assistant', authority: '成绩 3 条', narration: 'done', content: '润色过的句子',
      refs: [{ label: '成绩管理', route: '/scores' }], isHelp: true, question: '成绩怎么样'
    })])
    expect(out[0].authority).toBe('成绩 3 条')
    expect(out[0].content).toBe('润色过的句子')
    expect(out[0].narration).toBe('done')
    expect(out[0].refs).toEqual([{ label: '成绩管理', route: '/scores' }])
    expect(out[0].isHelp).toBe(true)
    expect(out[0].question).toBe('成绩怎么样')
  })

  it('兜底的建议按钮存下来（它随页面变，重算会显示成别的页面的问法）', () => {
    const out = toStoredMessages([msg({
      isHelp: true, suggest: [{ label: '本月考勤', text: '这个月考勤怎么样' }]
    })])
    expect(out[0].suggest).toEqual([{ label: '本月考勤', text: '这个月考勤怎么样' }])
  })

  it('建议按钮过一遍净化：磁盘上的脏数据不该变成点不动的空按钮', () => {
    const out = toStoredMessages([msg({
      suggest: [null, {}, { label: 'x' }, { text: 'y' }, { label: 1, text: 2 },
        { label: '好', text: '这个月考勤怎么样', extra: '丢掉' }]
    })])
    expect(out[0].suggest).toEqual([{ label: '好', text: '这个月考勤怎么样' }])
  })

  it('没有建议按钮时是空数组而不是 undefined（模板直接读它）', () => {
    expect(toStoredMessages([msg()])[0].suggest).toEqual([])
  })

  it('卡片存下来（它画的是"那一次"算出来的数，重算画不出同一张图）', () => {
    const card = {
      kind: 'bars', title: '按学生的加权平均分排名', unit: '分',
      rows: [{ label: '张伟', value: 88.5, text: '88.5 分' }], note: '', delta: ''
    }
    expect(toStoredMessages([msg({ role: 'assistant', cards: [card] })])[0].cards).toEqual([card])
  })

  it('卡片过一遍净化：形状不对的整张丢掉，不"尽力渲染"', () => {
    // 一半可信的卡片比没有卡片更坏 —— 柱高来自 value，value 是字符串时
    // 宽度算出来是 NaN，屏幕上是一排零宽的空气，还占着地方
    const out = toStoredMessages([msg({
      cards: [
        null, {}, { kind: '按名字' }, { kind: 'bars', rows: [] },          // 都不成形
        { kind: 'bars', title: '榜', unit: '分', rows: [{ label: '', value: 1 }, { label: '李四', value: 'x' }] },
        { kind: 'bars', title: '榜', unit: '分', rows: [{ label: '张伟', value: 88.5, text: '88.5 分', extra: 1 }] }
      ]
    })])
    expect(out[0].cards).toHaveLength(2)
    // 空 label 的行被丢掉；value 不是数 → null（界面画 0 宽，不是 NaN 宽）
    expect(out[0].cards[0].rows).toEqual([{ label: '李四', value: null, text: '' }])
    // extra 字段不落盘：形状是白名单，不是"原样搬运"
    expect(out[0].cards[1].rows).toEqual([{ label: '张伟', value: 88.5, text: '88.5 分' }])
  })

  it('读回来也过同一把筛子（这条路的数据从没经过 toStoredMessages）', () => {
    const { messages } = loadMessages([{ messages: [{ id: 1, role: 'assistant', cards: [{ kind: 'x' }] }] }])
    expect(messages[0].cards).toEqual([])
  })

  it('「换个视角」的依据存下来：答了哪几个栏目、当前是哪种视角（3c-3）', () => {
    // 不存 ids：读回来时只能按当前页面猜它答的是哪个栏目，
    // 于是老气泡底下会冒出一排今天的能力表算出来的按钮，点了答的是别的事
    const out = toStoredMessages([msg({ role: 'assistant', ids: ['scores'], shapeMode: 'rank' })])
    expect(out[0].ids).toEqual(['scores'])
    expect(out[0].shapeMode).toBe('rank')
  })

  it('视角名不是认识的那四个 → 当作没在看特定视角（界面据此把按钮放回去）', () => {
    // 界面拿它和 shapeLenses 的 mode 逐个比对：留一个不认识的字符串进来，
    // **每个**按钮都会被判成"不是当前视角"，看上去像点哪个都没反应
    const out = toStoredMessages([msg({ role: 'assistant', ids: ['scores', 7], shapeMode: '按科目' })])
    expect(out[0].shapeMode).toBeNull()
    expect(out[0].ids).toEqual(['scores'])
  })

  it('读回来也过同一把筛子：ids / shapeMode 同样只认认识的形状', () => {
    const { messages } = loadMessages([{ messages: [
      { id: 1, role: 'assistant', ids: 'scores', shapeMode: 'group' },
      { id: 2, role: 'assistant', ids: ['scores', null], shapeMode: 'trend' }
    ] }])
    // 不是数组的 ids 当作空（字符串会被模板当数组用 → v-for 逐字符）
    expect(messages[0].ids).toEqual([])
    expect(messages[0].shapeMode).toBe('group')
    expect(messages[1].ids).toEqual(['scores'])
  })

  it('缺字段补成安全默认值，不把 undefined 写进磁盘', () => {
    const out = toStoredMessages([{ id: 3, role: 'assistant' }])
    expect(out[0].content).toBe('')
    expect(out[0].note).toBe('')
    expect(out[0].narration).toBe('none')
    expect(out[0].refs).toEqual([])
    expect(out[0].isHelp).toBe(false)
    expect(out[0].suggest).toEqual([])
    expect(out[0].cards).toEqual([])
  })

  it('返回的是纯数据 —— 没有 reactive 引用，能直接过 IndexedDB 的 structuredClone', () => {
    const out = toStoredMessages([msg()])
    expect(() => structuredClone(out)).not.toThrow()
    expect(JSON.parse(JSON.stringify(out))).toEqual(out)
  })

  it('超过上限只留最近的', () => {
    const many = Array.from({ length: MAX_MESSAGES + 20 }, (_, i) => msg({ id: i + 1, content: `第${i + 1}条` }))
    const out = toStoredMessages(many)
    expect(out.length).toBe(MAX_MESSAGES)
    expect(out[0].content).toBe('第21条')          // 前 20 条被丢掉
    expect(out[out.length - 1].content).toBe(`第${MAX_MESSAGES + 20}条`)
  })

  it('空输入不炸', () => {
    expect(toStoredMessages([])).toEqual([])
    expect(toStoredMessages(null)).toEqual([])
    expect(toStoredMessages(undefined)).toEqual([])
  })
})

describe('loadMessages：把磁盘上的东西当不可信输入', () => {
  it('正常往返：存的能原样读回来，并回到不再流式的状态', () => {
    const stored = toStoredMessages([
      msg({ id: 1, role: 'user', content: '问' }),
      msg({ id: 2, role: 'assistant', authority: '答', streaming: true })
    ])
    const { messages, nextId } = loadMessages([{ messages: stored }])
    expect(messages.length).toBe(2)
    expect(messages[1].authority).toBe('答')
    // 磁盘上万一留着 streaming:true，读回来也必须复位，否则界面上永远是"校验中…"
    expect(messages[1].streaming).toBe(false)
    expect(nextId).toBe(2)
  })

  it('nextId 接在最大 id 之后 —— 不接到后面就会与 ++msgCounter 撞车', () => {
    // 撞车的表现是 v-for 的 key 重复，新消息把旧的那条顶掉
    const { nextId } = loadMessages([{ messages: [msg({ id: 7 }), msg({ id: 3 })] }])
    expect(nextId).toBe(7)
  })

  it('id 是脏数据时当作 0，不产生 NaN', () => {
    const { nextId } = loadMessages([{ messages: [msg({ id: 'abc' }), msg({ id: null })] }])
    expect(nextId).toBe(0)
    expect(Number.isNaN(nextId)).toBe(false)
  })

  it('形状不对就当没有会话，绝不半信半疑地塞进界面', () => {
    expect(loadMessages(null).messages).toEqual([])
    expect(loadMessages([]).messages).toEqual([])
    expect(loadMessages([{}]).messages).toEqual([])
    expect(loadMessages([{ messages: '不是数组' }]).messages).toEqual([])
    expect(loadMessages([{ messages: [null, 42, 'x'] }]).messages).toEqual([])
  })

  it('role 不认识的消息被丢掉（否则模板两条分支都不走，渲染出一块空白）', () => {
    const { messages } = loadMessages([{ messages: [
      msg({ id: 1, role: 'system' }), msg({ id: 2, role: 'user' })
    ] }])
    expect(messages.length).toBe(1)
    expect(messages[0].role).toBe('user')
  })

  it('读回来也截断到上限', () => {
    const many = Array.from({ length: MAX_MESSAGES + 5 }, (_, i) => msg({ id: i + 1 }))
    expect(loadMessages([{ messages: many }]).messages.length).toBe(MAX_MESSAGES)
  })
})
