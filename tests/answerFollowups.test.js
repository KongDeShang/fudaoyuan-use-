import { describe, it, expect } from 'vitest'
import { followUpsFor, studentFollowUps } from '../src/renderer/src/utils/ai/answerFollowups'
import { assembleAnswer } from '../src/renderer/src/utils/ai/answerDraft'

/**
 * 审计 M8：装配口里那句兜底原先写成 `pickSuggest(draft.suggest) || followUpsFor([id])`。
 * `pickSuggest` 恒返回**数组**，而 `[]` 在 JS 里是真值 —— `[] || x` 永远是 `[]`，
 * 右边那句一次都不会执行。表现是"数据类意图的回答永远没有'接下来可以问什么'"，
 * 而同一段注释却写着"放在这个漏斗里补，一处覆盖全部路径"。
 */
describe('装配口的追问兜底真的会执行（审计 M8）', () => {
  it('draft 不带 suggest → 漏斗里补一次追问（不是空数组）', () => {
    const a = assembleAnswer('attendance', '考勤情况', { lines: ['本月无异常'] })
    expect(Array.isArray(a.suggest)).toBe(true)
    expect(a.suggest.length, '兜底追问被死代码吃掉了').toBeGreaterThan(0)
    // 兜底来自 followUpsFor：默认那两条通用延伸
    expect(a.suggest[0]).toHaveProperty('label')
    expect(a.suggest[0]).toHaveProperty('text')
  })

  it('显式传了 suggest 就用显式的（不被兜底顶掉）', () => {
    const explicit = [{ label: '看名单', text: '名单有哪些' }]
    const a = assembleAnswer('attendance', '考勤情况', { lines: ['本月无异常'], suggest: explicit })
    expect(a.suggest).toEqual(explicit)
  })

  it('显式传了但**全是空条目**（形状不对）→ 退回兜底，而不是给一排点不动的按钮', () => {
    const a = assembleAnswer('attendance', '考勤情况', {
      lines: ['本月无异常'],
      suggest: [{ label: '', text: '' }, null, { nope: 1 }]
    })
    expect(a.suggest.length).toBeGreaterThan(0)
    for (const q of a.suggest) {
      expect(typeof q.label).toBe('string')
      expect(typeof q.text).toBe('string')
      expect(q.label.length).toBeGreaterThan(0)
    }
  })
})

describe('answerFollowups：回答底部追问引导（2.6）', () => {
  it('按命中意图给延伸问法：问考勤给缺勤/请假/出勤率', () => {
    const f = followUpsFor(['attendance'], '这个月考勤怎么样')
    expect(f.length).toBeGreaterThan(0)
    expect(f.length).toBeLessThanOrEqual(3)
    // 原问题里的「考勤」不再出现在问法里（点了等于重问一遍）
    for (const q of f) expect(q.text).not.toContain('考勤')
  })

  it('重复问法会去掉：模板里的问法与原问题撞了就不给', () => {
    const f = followUpsFor(['scores'], '各科平均分是多少')
    const texts = f.map(q => q.text)
    expect(texts).not.toContain('各科平均分是多少')
  })

  it('最多 3 条', () => {
    const f = followUpsFor(['attendance', 'scores', 'talks', 'tasks'], '')
    expect(f.length).toBeLessThanOrEqual(3)
  })

  it('没登记模板的域给通用延伸', () => {
    const f = followUpsFor(['logs'], '')
    expect(f.length).toBeGreaterThan(0)
  })

  it('每条都是可点的 {label, text}，text 是完整问句', () => {
    for (const q of followUpsFor(['honor'], '')) {
      expect(typeof q.label).toBe('string')
      expect(typeof q.text).toBe('string')
      expect(q.text.length).toBeGreaterThan(1)
    }
  })

  it('学生类回答的追问围绕这个人展开', () => {
    const f = studentFollowUps('张伟')
    expect(f.length).toBe(3)
    for (const q of f) expect(q.text).toContain('张伟')
  })

  it('学生名为空时退回通用模板', () => {
    const f = studentFollowUps('')
    expect(f.length).toBeGreaterThan(0)
  })

  it('学生信息类 id（studentInfo）不参与模板拼接', () => {
    // 调用方应改用 studentFollowUps；即使误传也不产出空按钮
    const f = followUpsFor(['studentInfo'], '张伟怎么样')
    expect(f.length).toBeGreaterThan(0)
  })
})

describe('answerFollowups：常问记忆（批次 8）', () => {
  it('有常问班级时，把「常问的 X 班」放在候选最前面', () => {
    const f = followUpsFor(['attendance'], '这个月考勤怎么样', {
      memory: { items: [{ kind: 'class', value: '计算机1班', count: 3, at: 1 }] }
    })
    expect(f[0].label).toContain('计算机1班')
    expect(f[0].text).toContain('计算机1班')
  })

  it('没有班级时用常问学生', () => {
    const f = followUpsFor(['talks'], '最近谈话怎么样', {
      memory: { items: [{ kind: 'student', value: '张伟', count: 2, at: 1 }] }
    })
    expect(f[0].text).toContain('张伟')
  })

  it('没有记忆时行为不变（候选逐字相同）', () => {
    const base = followUpsFor(['attendance'], '这个月考勤怎么样')
    const empty = followUpsFor(['attendance'], '这个月考勤怎么样', { memory: { items: [] } })
    expect(empty).toEqual(base)
  })
})
