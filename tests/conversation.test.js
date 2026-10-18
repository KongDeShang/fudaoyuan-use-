import { describe, it, expect } from 'vitest'
import {
  toStoredMessages, loadMessages, MAX_MESSAGES,
  loadSessions, upsertStoredSession, MAX_SESSIONS,
  sessionTitle, sessionMeta, filterSessions
} from '../src/renderer/src/utils/ai/conversation.js'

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

/**
 * 兜底气泡上的两个布尔值（2026-10-08）。
 *
 * 这两个都不是"内部状态"，而是**界面要读的**：`clarify` 换那句引导语
 * （"你是想问哪方面？点一个试试" / "可以再问我"），`tierGap` 决定下面挂不挂
 * 「看档位对比」。它们此前都不在白名单里，表现是**重开会话后**同一句话变了个说法、
 * 同一颗按钮不见了 —— 而正文里"当前档位回复不了"那句还在，读起来就是"说了原因不给出口"。
 */
describe('兜底气泡：泛问/跑题 与 档位缺口都要落盘往返', () => {
  it('clarify 往返（不在白名单里时，重开后引导语会退化成另一句）', () => {
    const out = toStoredMessages([msg({ isHelp: true, clarify: true })])
    expect(out[0].clarify).toBe(true)
    const { messages } = loadMessages([{ messages: toStoredMessages([msg({ isHelp: true, clarify: true })]) }])
    expect(messages[0].clarify).toBe(true)
  })

  it('tierGap 往返（丢了它，正文说"当前档位回复不了"、按钮却没了）', () => {
    const out = toStoredMessages([msg({ isHelp: true, tierGap: true, clarify: false })])
    expect(out[0].tierGap).toBe(true)
    const { messages } = loadMessages([{ messages: toStoredMessages([msg({ isHelp: true, tierGap: true })]) }])
    expect(messages[0].tierGap).toBe(true)
  })

  it('两个都落成布尔值，不留 undefined（模板拿它们做 v-if / 三元）', () => {
    const out = toStoredMessages([msg()])
    expect(out[0].clarify).toBe(false)
    expect(out[0].tierGap).toBe(false)
    // 磁盘上被人塞了脏值 → 读回来仍是布尔
    const { messages } = loadMessages([{ messages: [{ ...msg(), clarify: 'yes', tierGap: 1 }] }])
    expect(typeof messages[0].clarify).toBe('boolean')
    expect(typeof messages[0].tierGap).toBe('boolean')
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

/* ────────────────────────── 多会话 ──────────────────────────
 * 这一组测的是"会话与会话之间"的事，前面那一组只关心"一条会话内部"。
 * 边界都在**会不会误伤别的会话**上：
 *   · 写：每次存盘只能覆盖当前这一条，其余原样带着走；
 *   · 读：三种历史形状都要接住（`conversations` 这个字段一路没改过名）；
 *   · 丢：超过 20 个丢最久没用过的，丢的是**整个会话**而不是每条丢一点。
 */
const sess = (id, over = {}) => ({
  id, title: `会话${id}`,
  createdAt: 1000, updatedAt: 1000,
  messages: [msg({ id: 1, role: 'user', content: `问${id}` })],
  ...over
})

describe('loadSessions：三种历史形状都要接住', () => {
  it('① 最新形状：id/title/时间/truncated 都读回来', () => {
    const { sessions, activeId } = loadSessions([
      sess('a', { updatedAt: 200, truncated: true }),
      sess('b', { updatedAt: 100 })
    ])
    expect(sessions.map(s => s.id)).toEqual(['a', 'b'])   // 按 updatedAt 降序
    expect(sessions[0].truncated).toBe(true)
    expect(activeId).toBe('a')                            // 没有 active 标记时退回最近用过的
  })

  it('② 第 2 刀那版（没有 createdAt）：用 updatedAt 顶上', () => {
    const { sessions } = loadSessions([{ id: 'main', title: '旧会话', updatedAt: 500, messages: [msg()] }])
    expect(sessions[0].createdAt).toBe(500)
    expect(sessions[0].id).toBe('main')
  })

  it('③ 更早那版（整份就是一个消息数组）：包成一个会话，id 固定', () => {
    // backup.test.js 里那份 [{id:1,role:'user',content:'问问看'}] 就是形状 ③。
    // 认不出来就会把它当"没有会话"整个丢掉 —— 用户的对话记录凭空消失。
    const { sessions } = loadSessions([{ id: 1, role: 'user', content: '问问看' }])
    expect(sessions).toHaveLength(1)
    expect(sessions[0].id).toBe('legacy')
    expect(sessions[0].title).toBe('问问看')
    // id 必须是**固定值**：每次读都生成新 id，会让"当前会话"在两次读取之间对不上
    expect(loadSessions([{ id: 1, role: 'user', content: '问问看' }]).sessions[0].id).toBe('legacy')
  })

  it('空会话不占位置（新建了没说话就退出，下次启动不该多一行空白）', () => {
    const { sessions } = loadSessions([sess('a'), { id: 'b', messages: [] }, { id: 'c', messages: [null] }])
    expect(sessions.map(s => s.id)).toEqual(['a'])
  })

  it('认不出的记录一律不要，而不是"尽力兜底"', () => {
    expect(loadSessions(null).sessions).toEqual([])
    expect(loadSessions([null, 42, 'x', {}]).sessions).toEqual([])
    expect(loadSessions([{ id: 'a' }]).sessions).toEqual([])   // 没有 messages
  })

  it('同 id 只留一条（重复记录会让用户点哪条看到哪个版本变成运气）', () => {
    const { sessions } = loadSessions([sess('a', { title: '旧' }), sess('a', { title: '新', updatedAt: 200 })])
    expect(sessions).toHaveLength(1)
  })

  it('超过上限只留最近用过的 20 个', () => {
    const many = Array.from({ length: MAX_SESSIONS + 5 }, (_, i) => sess(`s${i}`, { updatedAt: i }))
    const { sessions } = loadSessions(many)
    expect(sessions).toHaveLength(MAX_SESSIONS)
    // 丢的是**最久没用过的**（updatedAt 小的）
    expect(sessions[0].id).toBe(`s${MAX_SESSIONS + 4}`)
    expect(sessions.some(s => s.id === 's0')).toBe(false)
  })

  it('active 标记说了算：上次停在哪个会话就回到哪个', () => {
    const { activeId } = loadSessions([sess('a', { updatedAt: 200 }), sess('b', { updatedAt: 100, active: true })])
    expect(activeId).toBe('b')
  })
})

describe('upsertStoredSession：只覆盖当前这一条', () => {
  it('存第二条不会把第一条删掉 —— 这是整个多会话的地基', () => {
    // 早期实现是 store.conversations = [当前]：切一次会话就把别的全删了，
    // 而界面上看起来一切正常（列表里本来就只剩你在看的那一条）
    const after1 = upsertStoredSession([], sess('a'), 'a')
    const after2 = upsertStoredSession(after1, sess('b'), 'b')
    expect(after2.map(s => s.id).sort()).toEqual(['a', 'b'])
  })

  it('同 id 是**替换**不是追加（追加会让列表里出现两条同名会话）', () => {
    const first = upsertStoredSession([], sess('a', { title: '旧' }), 'a')
    const second = upsertStoredSession(first, sess('a', { title: '新' }), 'a')
    expect(second).toHaveLength(1)
    expect(second[0].title).toBe('新')
  })

  it('空会话不落盘（存下来下次启动就多一行点开是空的）', () => {
    const list = upsertStoredSession([sess('a')], { id: 'a', messages: [] }, 'a')
    expect(list).toEqual([])
  })

  it('active 只落在当前这一条上，其余一律清掉', () => {
    const list = upsertStoredSession([sess('a', { active: true }), sess('b')], sess('b'), 'b')
    expect(list.find(s => s.id === 'a').active).toBe(false)
    expect(list.find(s => s.id === 'b').active).toBe(true)
  })

  it('超过上限时丢最久没用过的，留下的是最近的 20 个', () => {
    let list = []
    for (let i = 0; i < MAX_SESSIONS + 3; i++) {
      list = upsertStoredSession(list, sess(`s${i}`, { updatedAt: i * 10 }), `s${i}`)
    }
    expect(list).toHaveLength(MAX_SESSIONS)
    expect(list.some(s => s.id === 's0')).toBe(false)
    expect(list.some(s => s.id === `s${MAX_SESSIONS + 2}`)).toBe(true)
  })

  it('交出去的是纯数据（能直接过 structuredClone）', () => {
    const list = upsertStoredSession([], sess('a'), 'a')
    expect(() => structuredClone(list)).not.toThrow()
  })
})

describe('sessionTitle / sessionMeta / filterSessions', () => {
  it('标题取**第一条用户说的话** —— 用户自己打的字就是最好的 tag', () => {
    expect(sessionTitle([msg({ role: 'assistant', content: '答' }), msg({ role: 'user', content: '这个班成绩怎么样' })]))
      .toBe('这个班成绩怎么样')
  })

  it('标题过长截断加省略号；换行/连续空白压成单空格', () => {
    const long = sessionTitle([msg({ role: 'user', content: '一'.repeat(40) })])
    expect(long.length).toBeLessThanOrEqual(25)     // 24 字 + …
    expect(long.endsWith('…')).toBe(true)
    expect(sessionTitle([msg({ role: 'user', content: '第一行\n\n第二行' })])).toBe('第一行 第二行')
  })

  it('没有用户消息时给个中性名（不是空串 —— 列表一行会空着）', () => {
    expect(sessionTitle([])).toBe('新的对话')
    expect(sessionTitle([msg({ role: 'assistant', content: '答' })])).toBe('新的对话')
  })

  it('sessionMeta **不含正文**：列表不需要，带上就是每帧搬 4000 条字符串', () => {
    const m = sessionMeta(sess('a', { truncated: true }))
    expect(m.messages).toBeUndefined()
    expect(m.count).toBe(1)
    expect(m.truncated).toBe(true)
  })

  it('sessionMeta 接得住脏记录，不产生 id: undefined', () => {
    expect(sessionMeta(null)).toEqual({ id: '', title: '新的对话', updatedAt: 0, truncated: false, count: 0 })
  })

  it('搜索搜的是**正文**，不只是标题', () => {
    // 只搜标题是不够的：用户记得的往往是后面某一句（"那次问宿舍的"）
    const list = [
      sess('a', { title: '这个班成绩怎么样', messages: [msg({ content: '这个班成绩怎么样' })] }),
      sess('b', { title: '这个班成绩怎么样', messages: [msg({ content: '马娜的宿舍是哪间' })] })
    ]
    expect(filterSessions(list, '宿舍').map(s => s.id)).toEqual(['b'])
    expect(filterSessions(list, '成绩').map(s => s.id)).toEqual(['a', 'b'])
  })

  it('搜索不看大小写；空关键词返回全部', () => {
    const list = [sess('a', { title: 'PSYCH 情况' })]
    expect(filterSessions(list, 'psych')).toHaveLength(1)
    expect(filterSessions(list, '   ')).toHaveLength(1)
    expect(filterSessions(null, 'x')).toEqual([])
  })

  it('搜索也搜权威结论（用户记得的是"那个 87.5 分的"）', () => {
    const list = [sess('a', { messages: [msg({ role: 'assistant', authority: '加权平均分 87.5 分' })] })]
    expect(filterSessions(list, '87.5')).toHaveLength(1)
  })
})

/**
 * 写提案卡落盘（AI 写操作链路）。
 *
 * 这一块的特殊之处：`status` 是**界面的依据**，而它经磁盘往返 ——
 * 认不出的状态必须降级成「已失效」，不能让界面按一个不认识的词去渲染按钮。
 * 反过来，`rolledback`（写进去过又撤回来）与 `cancelled`（从没写过）必须
 * 各自活着：混成一个就再也看不出"这条到底动没动过数据"。
 */
describe('叙述层（本地模型润色）落盘', () => {
  it("'running' 是临时态：存的时候落成 'none'，读回来也必须是 'none'", () => {
    // 关窗那一刻正好在生成，就会把 running 写进磁盘 —— 下次读回来是一个
    // 永远转不完的润色圈，而那一轮早在几天前就结束了
    const [stored] = toStoredMessages([msg({ role: 'assistant', narration: 'running' })])
    expect(stored.narration).toBe('none')
    // 读入口的数据从没经过 toStoredMessages（旧版本写的、手工改过的 JSON），
    // 所以这条路要单独再筛一遍
    const { messages } = loadMessages([{ messages: [msg({ role: 'assistant', narration: 'running' })] }])
    expect(messages[0].narration).toBe('none')
  })

  it('润色正文与状态一起往返，且**不顶替**权威结论', () => {
    const stored = toStoredMessages([msg({
      role: 'assistant',
      authority: '本月有 2 条待跟进',
      content: '这个月有两条需要跟进。',
      narration: 'done'
    })])
    const { messages } = loadMessages([{ messages: stored }])
    expect(messages[0].authority).toBe('本月有 2 条待跟进')
    expect(messages[0].content).toBe('这个月有两条需要跟进。')
    expect(messages[0].narration).toBe('done')
  })

  it('"为什么没润色"要存下来 —— 它和"压根没打算润色"不是一回事', () => {
    // 不存的话，一条因为数字校验没过而回退的结论，读回来与一条本来就不润色的
    // 长得一模一样，用户再也看不出"当时模型给过一个不靠谱的版本"
    const label = '本地润色未通过数字校验，已改用内置结论'
    const [stored] = toStoredMessages([msg({ role: 'assistant', narrationLabel: label })])
    expect(stored.narrationLabel).toBe(label)
    expect(loadMessages([{ messages: [stored] }]).messages[0].narrationLabel).toBe(label)
  })

  it('narrationLabel 是脏数据时当成没有，不把对象塞进模板', () => {
    const { messages } = loadMessages([{ messages: [msg({ narrationLabel: { oops: 1 } })] }])
    expect(messages[0].narrationLabel).toBe('')
  })
})

/**
 * 批量写确认卡落盘（任务 6：一句话拆出多条写操作）。
 *
 * 这一条的故障长得特别隐蔽：`writeProposals` 一度不在白名单里，于是
 * `out.writeProposals` 恒为 undefined，下面那句"不是数组就当空数组"把它悄悄
 * 变成 `[]` —— 一次落盘、重新打开会话，确认卡**整片消失**，而同一段
 * "我帮你写了 3 条"的文字还挂在气泡上。界面在说一句磁盘对不上的话。
 */
describe('批量写提案卡落盘', () => {
  const wp = (id, status = 'pending') => ({
    id, title: '新建谈话记录', summary: '为 张伟 新建一条谈话记录', status,
    diff: [{ field: 'studentName', label: '学生', old: '', new: '张伟' }]
  })

  it('多张确认卡要留下来（落盘一次就整片消失是最难查的那种）', () => {
    const [stored] = toStoredMessages([msg({ role: 'assistant', writeProposals: [wp('w1'), wp('w2')] })])
    expect(stored.writeProposals.map(p => p.id)).toEqual(['w1', 'w2'])
    expect(loadMessages([{ messages: [stored] }]).messages[0].writeProposals.map(p => p.id))
      .toEqual(['w1', 'w2'])
  })

  it('每张卡各自过一遍净化：认不出的状态降级、plan 不落盘', () => {
    const [stored] = toStoredMessages([msg({
      role: 'assistant',
      writeProposals: [wp('w1', 'whatever'), { ...wp('w2'), plan: { tool: 'createTalk' } }]
    })])
    expect(stored.writeProposals[0].status).toBe('expired')
    expect(Object.keys(stored.writeProposals[1]).sort())
      .toEqual(['diff', 'id', 'impact', 'impactUnit', 'riskLevel', 'riskText', 'status', 'summary', 'targetLabel', 'title'])
  })

  it('不是数组时是空数组（模板直接读 .length），脏项按张丢掉', () => {
    expect(toStoredMessages([msg({ writeProposals: 'oops' })])[0].writeProposals).toEqual([])
    expect(toStoredMessages([msg({ writeProposals: [null, 42, wp('w1')] })])[0].writeProposals)
      .toHaveLength(1)
  })
})

describe('写提案卡：状态白名单与往返', () => {
  const withProp = (status) => msg({
    role: 'assistant',
    authority: '我可以帮你新建谈话记录',
    writeProposal: {
      id: 'w_abc123', title: '新建谈话记录', summary: '为 张伟 新建一条谈话记录', status,
      diff: [{ field: 'studentName', label: '学生', old: '', new: '张伟' }]
    }
  })

  it('七个状态原样存下、原样读回', () => {
    for (const s of ['pending', 'done', 'cancelled', 'rolledback', 'invalid', 'failed', 'expired']) {
      const [stored] = toStoredMessages([withProp(s)])
      expect(stored.writeProposal.status).toBe(s)
      const { messages } = loadMessages([{ messages: [withProp(s)] }])
      expect(messages[0].writeProposal.status).toBe(s)
    }
  })

  it('认不出的状态降级成 expired（而不是原样透给界面）', () => {
    const [stored] = toStoredMessages([withProp('whatever')])
    expect(stored.writeProposal.status).toBe('expired')
    const { messages } = loadMessages([{ messages: [withProp('whatever')] }])
    expect(messages[0].writeProposal.status).toBe('expired')
  })

  it('只留展示形状：plan 与提取参数一律不落盘', () => {
    const [stored] = toStoredMessages([msg({
      role: 'assistant',
      writeProposal: { id: 'w_a', title: 't', status: 'pending', diff: [], plan: { tool: 'createTalk' }, params: { studentName: '张伟' } }
    })])
    const keys = Object.keys(stored.writeProposal).sort()
    expect(keys).toEqual(['diff', 'id', 'impact', 'impactUnit', 'riskLevel', 'riskText', 'status', 'summary', 'targetLabel', 'title'])
    expect(keys).not.toContain('plan')
    expect(keys).not.toContain('params')
  })

  it('形状不对的提案整条丢掉，不是"尽力渲染"', () => {
    expect(toStoredMessages([msg({ writeProposal: 'oops' })])[0].writeProposal).toBe(null)
    expect(loadMessages([{ messages: [msg({ writeProposal: null })] }]).messages[0].writeProposal).toBe(null)
  })
})

describe('敏感字段全文落盘（数据纯本机，不脱敏不加密）', () => {
  const INFO = [
    '张伟 · 计算机1班 · 男',
    '· 学号：2023001',
    '· 电话：13812345678',
    '· 身份证号：110101199001011234',
    '· 宿舍：1号楼101',
    '· 家庭住址：某省某市某区某路 1 号',
    '· 紧急联系人：张父（父亲）13900000000',
    '· 家庭情况：3 口人：父 张父（务农）；母 李母'
  ].join('\n')

  it('五类敏感行原文保留，其余原样留着', () => {
    const [stored] = toStoredMessages([msg({ role: 'assistant', authority: INFO })])
    expect(stored.authority).toBe(INFO)
  })

  it('号码在磁盘上一个都不少（全文直出，不留指针）', () => {
    const [stored] = toStoredMessages([msg({ role: 'assistant', authority: INFO })])
    for (const secret of ['13812345678', '110101199001011234', '13900000000', '某路 1 号', '李母']) {
      expect(stored.authority).toContain(secret)
    }
  })

  it('**旧数据**重写一遍也保留原文（同一落盘口，新老一致）', () => {
    // 模拟磁盘上已经躺着一条带原文的老消息：读回来、再落盘
    const legacy = [{ messages: [msg({ role: 'assistant', authority: INFO })] }]
    const { messages } = loadMessages(legacy)
    const [again] = toStoredMessages(messages)
    expect(again.authority).toContain('· 身份证号：110101199001011234')
  })

  it('润色文本（content）同样保留原文（同一落盘口）', () => {
    const [stored] = toStoredMessages([msg({ role: 'assistant', content: '· 电话：13812345678', authority: '' })])
    expect(stored.content).toBe('· 电话：13812345678')
  })

  it('不动内存里的那条消息（当次气泡照旧显示完整号码）', () => {
    const live = msg({ role: 'assistant', authority: INFO })
    toStoredMessages([live])
    expect(live.authority).toBe(INFO)
  })

  it('幂等：原文再落一次盘还是原文', () => {
    const once = toStoredMessages([msg({ role: 'assistant', authority: INFO })])[0]
    const twice = toStoredMessages([once])[0]
    expect(twice.authority).toBe(once.authority)
  })

  it('行首没有 `· 字段名：` 形状的普通句子不受影响', () => {
    const [stored] = toStoredMessages([msg({
      role: 'assistant',
      authority: '电话是两个学生都留了，但家庭住址这一列空着'
    })])
    expect(stored.authority).toBe('电话是两个学生都留了，但家庭住址这一列空着')
  })
})
