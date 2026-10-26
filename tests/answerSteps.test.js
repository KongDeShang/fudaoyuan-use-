import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { formatAgentTrace } from '../src/renderer/src/utils/ai/agentTrace.js'
import { assembleAnswer } from '../src/renderer/src/utils/ai/answerDraft.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 规则路径的**真实执行足迹**（《AI 思考链路优化计划》阶段 1 · 去假）。
 *
 * 这一批之前，规则层的思考过程是**事后还原**的：答案算完了，再按答案反推几条步骤，
 * 所以读起来机械、千篇一律（同一类问题每次都是同一段话）。
 * 现在构建器自己把**这次真做了的事**记下来（与 agentLoop 的 transcript 同构），
 * 思考过程面板零改动复用。
 *
 * 最要紧的判据：**足迹里的数字必须与结论逐字一致** —— 两者出自同一次计算，
 * 任何一处对不上就说明有一边是编的。
 *
 * fixture 事实（tests/fixtures/aiStore.js）：本月考勤只有张伟（男，出勤 1 次 = 100%）
 * 与丁一（男，缺勤 3 次 = 0%）两人有记录 → 平均 50%、低于 80% 的 1 名、连续缺勤 1 名。
 */

const textsOf = (steps) => (Array.isArray(steps) ? steps : []).map(s => s.text || s.thought || '').join(' | ')

describe('规则路径真实足迹', () => {
  it('考勤：足迹里的数字与结论逐字一致', () => {
    const a = answerQuestion('这个月考勤怎么样', makeStore())
    expect(Array.isArray(a.steps)).toBe(true)
    const t = textsOf(a.steps)
    expect(t).toContain('本月有考勤记录的学生 2 名')
    expect(t).toContain('平均缺勤占比 = 50%')
    expect(t).toContain('高于 20% 的 1 名')
    expect(t).toContain('连续缺勤 3 次及以上的 1 名')
    // 同一批数字必须也在结论正文里（逐字一致，不是各说各的）
    expect(a.plain).toContain('本月有考勤记录的学生 2 名，平均缺勤占比 50%')
    expect(a.plain).toContain('缺勤占比高于 20% 的有 1 名')
  })

  it('考勤：第一步记的是做过什么，不是想到了什么', () => {
    const a = answerQuestion('这个月考勤怎么样', makeStore())
    expect(a.steps[0].role).toBe('action')
    expect(a.steps[0].toolId).toBe('attendance.context')
    expect(a.steps[0].thought).toContain('缺勤占比')
  })

  it('考勤：空库时如实说没有记录，不假装算过', () => {
    const a = answerQuestion('这个月考勤怎么样', makeStore({ attendance: [] }))
    expect(textsOf(a.steps)).toContain('本月一条考勤记录都没有')
    expect(a.steps.some(s => s.role === 'observation' && s.ok === false)).toBe(true)
  })

  it('考勤：条件筛完一个都不剩时，足迹说清是筛掉的（而不是没数据）', () => {
    // 计算机1班只有张伟、丁一（都是男生）→ 再加性别女就一个都不剩
    const a = answerQuestion('计算机1班女生的考勤怎么样', makeStore())
    expect(textsOf(a.steps)).toContain('按条件筛完一个都不剩（原有 2 名）')
  })

  it('考勤：筛剩下的人本月没有记录时，与结论同一句话（不是「没数据」）', () => {
    // 女生是李四、王芳 —— 有档案、本月没有考勤记录
    const a = answerQuestion('女生的考勤怎么样', makeStore())
    const t = textsOf(a.steps)
    expect(t).toContain('筛出 2 名（条件没有筛掉人）')
    expect(t).toContain('筛剩下的这批人本月一条考勤都没有')
    // 这一句是合并作答（学生 + 考勤两条意图）：足迹也要拼在一起
    expect(a.ids).toEqual(['students', 'attendance'])
  })

  it('足迹与 agentLoop transcript 同构：面板能直接渲染', () => {
    const a = answerQuestion('这个月考勤怎么样', makeStore())
    const items = formatAgentTrace(a.steps)
    expect(items.length).toBeGreaterThanOrEqual(3)
    expect(items[0].kind).toBe('thought')
    expect(items[0].text).toContain('缺勤占比')
    expect(items.some(i => i.kind === 'observation')).toBe(true)
  })

  it('成绩：足迹与结论同一批数（含"没填分数的不进分母"这一步）', () => {
    // fixture：4 条成绩（78.5 / 52 / 91 / 66），都有分数 → 平均得分率 71.9%
    const a = answerQuestion('班里的成绩情况怎么样', makeStore())
    const t = textsOf(a.steps)
    expect(t).toContain('读到 4 条成绩记录')
    expect(t).toContain('4 条有分数（0 条空着，不进分母）')
    expect(t).toContain('平均得分率 71.9%')
    expect(t).toContain('及格率 75%，优秀率 25%')
    expect(t).toContain('不及格 1 条，涉及 1 名学生')
    // 同一批数字必须在结论正文里也找得到
    expect(a.plain).toContain('平均得分率 71.9%')
    expect(a.plain).toContain('及格率 75%，优秀率 25%')
  })

  it('成绩：空表时如实说一条记录都没有，不假装算过', () => {
    const a = answerQuestion('班里的成绩情况怎么样', makeStore({ scores: [] }))
    expect(textsOf(a.steps)).toContain('成绩表里一条记录都没有')
  })

  it('任务：足迹与结论同一批数（含逾期与高优先级）', () => {
    // fixture：3 项（待办 P0 已逾期 / 进行中 / 已完成）
    const a = answerQuestion('有多少待办任务逾期了', makeStore())
    const t = textsOf(a.steps)
    expect(t).toContain('读到 3 项任务')
    expect(t).toContain('待办 1 项，进行中 1 项，已完成 1 项')
    expect(t).toContain('已逾期 1 项，其中高优先级 1 项')
    expect(a.plain).toContain('已逾期 1 项，其中高优先级 1 项')
  })

  it('谈话：足迹里的数都在结论里（覆盖人数 / 本月人次 / 待回访）', () => {
    const a = answerQuestion('谈话和回访情况', makeStore())
    const t = textsOf(a.steps)
    expect(t).toContain('读到 3 条谈话记录')
    expect(t).toContain('覆盖 3 名学生')
    expect(t).toContain('本月完成 2 人次')
    expect(t).toContain('待回访 2 条，其中已逾回访日期 1 条')
    expect(a.plain).toContain('共 3 条谈话记录，覆盖 3 名学生')
  })

  it('概览：四个来源都各留一步', () => {
    const a = answerQuestion('一共有多少学生', makeStore())
    const t = textsOf(a.steps)
    expect(t).toContain('在册学生 4 名')
    expect(t).toContain('分布在 2 个班级')
    expect(t).toContain('重点关注 3 人')
    expect(t).toContain('待办工作任务 2 项，谈话记录 3 条')
  })

  it('学业预警：状态分布进足迹', () => {
    const a = answerQuestion('学业预警的学生有几个', makeStore())
    const t = textsOf(a.steps)
    expect(t).toContain('读到 2 条预警记录')
    expect(t).toContain('预警中 1 条，已帮扶 1 条，已解除 0 条')
    expect(a.plain).toContain('预警中 1 条，已帮扶 1 条，已解除 0 条')
  })

  it('心理：只报"有几条处于高危或危机"，不复述姓名以外的细节', () => {
    const a = answerQuestion('有没有心理危机的学生', makeStore())
    const t = textsOf(a.steps)
    expect(t).toContain('读到 2 条记录')
    expect(t).toContain('其中 2 条处于高危或危机状态')
    expect(a.plain).toContain('其中 2 条处于高危或危机状态')
  })

  it('重点关注：级别分布 + 一级列名那一步', () => {
    const a = answerQuestion('哪些学生需要重点关注', makeStore())
    const t = textsOf(a.steps)
    expect(t).toContain('一级 1 人，二级 1 人，三级 1 人')
    expect(t).toContain('一级关注 1 人，已在结论里列名')
    expect(a.plain).toContain('一级关注：张伟')
  })

  it('规则告警：扫一遍 → 按严重度分级 → 严重涉及几名学生', () => {
    const a = answerQuestion('有什么风险提醒吗', makeStore())
    const t = textsOf(a.steps)
    expect(t).toContain('按预警规则扫一遍各栏目数据')
    // ⚠️ 这里**不能钉死条数**：它由夹具数据算出，别人往夹具里加一条记录就会红，
    // 而红的理由跟"足迹对不对"毫无关系（已经被并行工作线撞过一次：13 → 14）。
    // 改成断言**结构与自洽**：总数有、分级之和等于总数、严重级别能落到学生数。
    const joined = String(t)   // textsOf 返回的是拼好的字符串（不是数组）
    const total = Number((joined.match(/共触发 (\d+) 条/) || [])[1])
    expect(Number.isFinite(total), '没写出共触发多少条：' + joined.slice(0, 120)).toBe(true)
    const split = joined.match(/严重 (\d+) 条，警告 (\d+) 条，提示 (\d+) 条/)
    expect(split, '没写出分级明细').toBeTruthy()
    const [, s, w, h] = split.map(Number)
    expect(s + w + h, '分级之和与总数对不上').toBe(total)
    expect(joined).toMatch(/严重级别涉及 \d+ 名学生/)
  })

  it('就业去向：登记人数 / 落实率 / 待就业都进足迹', () => {
    // fixture：张伟 已签约、丁一 待就业 → 登记 2 人、落实 1 人、落实率 50%
    const a = answerQuestion('毕业生就业落实情况如何', makeStore())
    const t = textsOf(a.steps)
    expect(t).toContain('读到 2 条就业去向记录')
    expect(t).toContain('已签约 1 人，落实去向 1 人，落实率 50%')
    expect(t).toContain('待就业 1 人')
    expect(a.plain).toContain('已签约 1 人，落实去向 1 人，落实率 50%')
  })

  it('契约：构建器没给足迹时 steps 是 null（不是空数组）', () => {
    // 这条盯着的是**契约定式**，不是某个具体构建器：空数组会被 `||` 当成
    // "有足迹"，面板于是空着 —— 必须用 null 表示"这条没有手写足迹"。
    const a = assembleAnswer('someIntent', '标题', { lines: ['一句话结论'] })
    expect(a.steps).toBe(null)
  })
})
