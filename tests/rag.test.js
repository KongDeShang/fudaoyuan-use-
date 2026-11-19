/**
 * v2.4 · RAG 检索增强（阶段 1.2）单测。
 *
 * 覆盖：检索命中（学生/班级/栏目）、检索为空、上下文打包格式、
 * 数字护栏（溯源通过 / 编数弃用）。tryRagAnswer 的模型调用用 mock 走通全链。
 */
import { describe, it, expect, vi } from 'vitest'
import {
  retrieveRelevant, buildRagContext, guardRagNumbers, guardRagClaims
} from '../src/renderer/src/utils/ai/rag'

/**
 * tryRagAnswer 的模型调用 mock（全链用例共用）。
 *
 * 注意：rag 模块需**动态 import** 才能吃到 vi.mock —— 顶部静态 import 的实例
 * 已经绑定真实 llmClient，mock 不会生效（前一个版本就是这么错的）。
 * vi.mock 是**文件级提升**的：同一个模块只能 mock 一次，多个定义会互相覆盖，
 * 所以这里只声明一次，各用例用 mockImplementation 切换 llmStatus / llmGenerate。
 * vitest 5 起 `vi.hoisted` / `vi.mock` 必须写在模块顶层（这里即顶层）。
 */
const mocks = vi.hoisted(() => ({
  llmAvailable: vi.fn(() => true),
  llmStatus: vi.fn(() => Promise.resolve({ currentTierId: 'plus', state: 'ready' })),
  llmGenerate: vi.fn(() => Promise.resolve({ ok: true, text: 'default' }))
}))
vi.mock('../src/renderer/src/utils/llmClient', () => mocks)

/** 一份小样本 store：3 名学生 + 谈话/考勤/成绩各几条 */
function makeStore() {
  return {
    students: [
      { id: 's1', name: '张三', class: '计算机1班' },
      { id: 's2', name: '李四', class: '计算机2班' },
      { id: 's3', name: '王五', class: '计算机1班' }
    ],
    talks: [
      { id: 't1', studentName: '张三', date: '2026-03-12', content: '挂科一门，情绪低落，已约家长沟通' },
      { id: 't2', studentName: '李四', date: '2026-04-02', content: '想退学去创业，已劝回' },
      { id: 't3', studentName: '王五', date: '2026-05-01', content: '成绩下滑，安排帮扶' }
    ],
    attendance: [
      { id: 'a1', studentName: '张三', class: '计算机1班', date: '2026-09-01', status: '缺勤' },
      { id: 'a2', studentName: '王五', class: '计算机1班', date: '2026-09-02', status: '迟到' }
    ],
    scores: [
      { id: 'sc1', studentName: '张三', class: '计算机1班', course: '高数', score: 61 },
      { id: 'sc2', studentName: '张三', class: '计算机1班', course: '英语', score: 45 }
    ]
  }
}

describe('retrieveRelevant：检索命中', () => {
  it('问某个学生 → 捞到该生在各关联集合的记录', () => {
    const r = retrieveRelevant('张三最近怎么样，有没有什么异常', makeStore())
    expect(r).not.toBeNull()
    expect(r.names).toContain('张三')
    const cols = r.groups.map(g => g.collection)
    expect(cols).toContain('talks')
    expect(cols).toContain('attendance')
    expect(cols).toContain('scores')
    // 只捞张三的，不混进李四的
    const allText = r.groups.map(g => g.rows.map(x => x.id)).flat()
    expect(allText).not.toContain('t2')
  })

  it('政策问题 → 命中政策库并作为一组上下文（OS-1）', () => {
    const store = makeStore()
    store.policy = [
      { id: 'p1', title: '家庭经济困难学生认定办法', category: '资助', content: '按 A/B/C 三等认定，需提交申请表与证明材料。' },
      { id: 'p2', title: '评优评奖实施细则', category: '评优', content: '综合测评前 30% 可参评。' }
    ]
    const r = retrieveRelevant('家庭经济困难学生认定的申请条件是什么', store)
    expect(r).not.toBeNull()
    const group = r.groups.find(g => g.collection === 'policy')
    expect(group).toBeTruthy()
    expect(group.rows[0].title).toContain('家庭经济困难')
  })

  it('普通问题不塞政策条文（触发词要窄）', () => {
    const store = makeStore()
    store.policy = [{ id: 'p1', title: '家庭经济困难学生认定办法', content: '按 A/B/C 三等认定。' }]
    const r = retrieveRelevant('张三最近怎么样', store)
    expect(r.groups.map(g => g.collection)).not.toContain('policy')
  })

  it('问班级 → 捞班级在考勤/成绩等集合的记录', () => {
    const r = retrieveRelevant('计算机1班这学期考勤怎么样', makeStore())
    expect(r).not.toBeNull()
    expect(r.className).toBe('计算机1班')
    const cols = r.groups.map(g => g.collection)
    expect(cols).toContain('attendance')
    expect(cols).toContain('scores')
  })

  it('问栏目（无学生无班级）→ 该栏目最近几条', () => {
    const r = retrieveRelevant('最近谈话记录有哪些', makeStore())
    expect(r).not.toBeNull()
    expect(r.groups.some(g => g.collection === 'talks')).toBe(true)
    // 没提学生和班级 → names / className 为空
    expect(r.names).toEqual([])
    expect(r.className).toBeNull()
  })

  it('什么都没命中 → null（调用方不调模型）', () => {
    expect(retrieveRelevant('今天天气怎么样', makeStore())).toBeNull()
    expect(retrieveRelevant('', makeStore())).toBeNull()
  })
})

describe('buildRagContext：打包', () => {
  it('分组标题 + 逐条渲染，带日期和正文', () => {
    const r = retrieveRelevant('张三最近怎么样', makeStore())
    const ctx = buildRagContext(r.groups)
    expect(ctx).toContain('【谈心谈话】')
    expect(ctx).toContain('2026-03-12')
    expect(ctx).toContain('挂科一门')
    expect(ctx).toContain('（张三）')
    // 不包含李四的记录（检索正确，打包才正确）
    expect(ctx).not.toContain('想退学')
  })
})

describe('guardRagNumbers：数字护栏', () => {
  const ctx = '张三高数 61 分、英语 45 分，谈话 1 条（2026-03-12），缺勤 1 次'
  it('回答里的长数字都能溯源 → 通过', () => {
    expect(guardRagNumbers('张三高数 61 分，缺勤 1 次', ctx)).toBe(true)
  })
  it('回答出现片段里没有的长数字 → 判幻觉弃用', () => {
    expect(guardRagNumbers('张三高数 61 分，挂科 120 门', ctx)).toBe(false)
    expect(guardRagNumbers('学号 20240088 的学生', ctx)).toBe(false)
  })
  it('短数字（序号/语气）不拦', () => {
    expect(guardRagNumbers('第一条、第 2 名、前 3 个', ctx)).toBe(true)
  })
  /**
   * 2.4 收紧的那一格：阈值从三位降到两位。
   *
   * 学生数据里三位数反而少 —— 人数、分数、百分比绝大多数是两位数，
   * 而护栏只在三位数上生效时，"平均分 88 分""15 人"这类**编造**可以随意上屏。
   * 代价（"第 2 名"这种两位序号也会被算成数据引用 → 整条回答弃用、回退规则答案）
   * 是刻意接受的：回退拿到的是更严谨的那一份，不是假数据。
   */
  it('两位数（人数/分数/百分比）必须能溯源 —— 这是收紧后的新边界', () => {
    // 片段里有的两位数：照旧放行
    expect(guardRagNumbers('张三高数 61 分、英语 45 分', ctx)).toBe(true)
    expect(guardRagNumbers('缺勤 1 次，谈话 1 条', ctx)).toBe(true)
    // 片段里没有的两位数：判幻觉（收紧前这三条全部放行）
    expect(guardRagNumbers('张三平均分 88 分', ctx)).toBe(false)
    expect(guardRagNumbers('缺勤 60%', ctx)).toBe(false)
    expect(guardRagNumbers('15 人未回访', ctx)).toBe(false)
  })
})

describe('guardRagClaims：声明级护栏（P3-2-5）', () => {
  const ctx = '张三高数 61 分、英语 45 分，谈话 1 条'
  const roster = ['张三', '李四', '王五']
  it('数字可溯源 + 只提片段里的学生 → 通过', () => {
    expect(guardRagClaims('张三高数 61 分', ctx, roster)).toBe(true)
  })
  it('提到检索片段之外的在册学生 → 判幻觉弃用', () => {
    expect(guardRagClaims('李四高数 61 分', ctx, roster)).toBe(false)
  })
  it('用户原问里提到的学生不算越界', () => {
    expect(guardRagClaims('李四高数 61 分', ctx, roster, '李四最近怎么样')).toBe(true)
  })
})

describe('tryRagAnswer：全链（mock 模型）', () => {
  it('检索为空 → 不调模型直接 null', async () => {
    const { tryRagAnswer } = await import('../src/renderer/src/utils/ai/rag')
    const r = await tryRagAnswer('今天天气怎么样', [], makeStore())
    expect(r).toBeNull()
  })

  it('档位不足（light）→ 不调模型直接 null', async () => {
    mocks.llmStatus.mockImplementation(() => Promise.resolve({ currentTierId: 'light', state: 'ready' }))
    const { tryRagAnswer } = await import('../src/renderer/src/utils/ai/rag')
    const r = await tryRagAnswer('张三最近怎么样', [], makeStore())
    expect(r).toBeNull()
  })

  it('模型基于片段回答且数字可溯源 → 返回 answer + thinking', async () => {
    mocks.llmStatus.mockImplementation(() => Promise.resolve({ currentTierId: 'plus', state: 'ready' }))
    mocks.llmGenerate.mockImplementation(() => Promise.resolve({
      ok: true,
      text: '张三这学期高数 61 分、英语 45 分，3 月有一次谈话，情绪需要关注。',
      thinking: '用户问张三的情况，先检索相关记录，再组织回答。'
    }))
    const { tryRagAnswer } = await import('../src/renderer/src/utils/ai/rag')
    const r = await tryRagAnswer('张三最近怎么样', [], makeStore())
    expect(r).not.toBeNull()
    expect(r.id).toBe('ragAnswer')
    expect(r.thinking).toContain('先检索相关记录')
    expect(r.text).toContain('61 分')
  })

  it('模型编了片段外没有的数字 → 护栏拦截，返回 null', async () => {
    mocks.llmGenerate.mockImplementation(() => Promise.resolve({
      ok: true,
      text: '张三这学期高数 61 分，还挂科 120 门，需要重点关注。',
      thinking: 'x'
    }))
    const { tryRagAnswer } = await import('../src/renderer/src/utils/ai/rag')
    const r = await tryRagAnswer('张三最近怎么样', [], makeStore())
    expect(r).toBeNull()
  })
})

describe('演示模式：进 prompt 前脱敏（G-7）', () => {
  it('姓名打码、内容与电话不进入上下文', () => {
    const store = makeStore()
    store.settings = { demoMode: true }
    store.students[0].phone = '13912345678'
    store.talks[0].content = '张三挂科，电话 13912345678，情绪低落'

    const r = retrieveRelevant('张三最近怎么样', store)
    const ctx = buildRagContext(r.groups)

    expect(ctx).not.toContain('张三')
    expect(ctx).toContain('张*')
    expect(ctx).not.toContain('13912345678')
    expect(ctx).not.toContain('情绪低落')
  })

  it('未开演示模式时保持原文（不能过度脱敏）', () => {
    const store = makeStore()
    const r = retrieveRelevant('张三最近怎么样', store)
    expect(buildRagContext(r.groups)).toContain('张三')
  })
})
