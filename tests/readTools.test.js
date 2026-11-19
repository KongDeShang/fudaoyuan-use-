import { describe, it, expect } from 'vitest'
import { READ_TOOLS, findTool, candidatesFor, runTool } from '../src/renderer/src/utils/ai/readTools.js'
import { isToolResult } from '../src/renderer/src/utils/ai/toolResult.js'

/**
 * 读工具注册表（第 3 期）。
 *
 * 这里测的是**工具层的契约**，不是它调用的那些统计函数的口径（那些各有各的用例）：
 *   · 每个工具都必须返回统一信封（否则循环里拿不到数字，核对器就瞎了）；
 *   · 不认识的工具、工具内部异常都**不能抛**，必须变成 fail 结果；
 *   · 两级路由真的在限流（3B 的上下文预算就靠它）。
 */

const STORE = {
  students: [
    { id: 's1', name: '张伟', class: '计算机1班', gender: '男', status: '在读', parentPhone: '13900139000' },
    { id: 's2', name: '李四', class: '计算机1班', gender: '女', status: '在读' },
    { id: 's3', name: '王五', class: '计算机2班', gender: '男', status: '在读' },
    // 一个什么记录都没有的班，专门用来验「没有」是 ok 而不是 fail
    { id: 's4', name: '赵六', class: '计算机3班', gender: '男', status: '在读' }
  ],
  scores: [
    { id: 'x1', studentName: '张伟', subject: '高等数学', score: 40, fullScore: 100, date: '2026-01-10' },
    { id: 'x2', studentName: '李四', subject: '高等数学', score: 90, fullScore: 100, date: '2026-01-10' },
    { id: 'x3', studentName: '王五', subject: '高等数学', score: 100, fullScore: 100, date: '2026-01-10' }
  ],
  attendance: [
    { id: 'a1', studentId: 's1', type: '缺勤', startDate: '2026-03-02' },
    { id: 'a2', studentId: 's1', type: '迟到', startDate: '2026-03-03' },
    { id: 'a3', studentId: 's2', status: '请假', date: '2026-03-04' },
    { id: 'a4', studentId: 's3', type: '缺勤', startDate: '2026-03-05' }
  ],
  talks: [
    { id: 't1', studentName: '张伟', date: '2026-03-01', followUp: true, followUpDone: false, followUpDate: '2000-01-01' },
    { id: 't2', studentName: '李四', date: '2020-01-01', followUp: true, followUpDone: true }
  ],
  // 模型主笔 backlog（2026-11-20）：电话 / 心理 / 家庭三个新工具的样本
  pcontact: [
    { id: 'pc1', studentName: '张伟', way: '电话', date: '2026-03-10', result: '已联系' },
    { id: 'pc2', studentName: '张伟', way: '电话', date: '2026-02-01', result: '未接通' },
    { id: 'pc3', studentName: '李四', way: '家访', date: '2026-03-05', result: '已联系' }
  ],
  psych: [
    { id: 'p1', studentName: '张伟', riskLevel: '高危', date: '2026-03-01', relieved: false },
    { id: 'p2', studentName: '张伟', riskLevel: '中危', date: '2026-01-01', relieved: false },
    { id: 'p3', studentName: '王五', riskLevel: '低危', date: '2026-02-01', relieved: true }
  ],
  finance: [
    { id: 'f1', studentName: '张伟', level: '特别困难', status: '已认定', amount: 3000, date: '2026-03-01' },
    { id: 'f2', studentName: '李四', level: '困难', status: '已认定', amount: 1500, date: '2026-03-02' }
  ],
  timetable: [
    {
      id: 'tt1', className: '计算机1班', term: '2025-2026学年第一学期',
      dayOfWeek: 3, period: 1, course: '高等数学', teacher: '张老师',
      location: 'A101', weeks: '每周', credit: 3
    },
    {
      id: 'tt2', className: '计算机1班', term: '2025-2026学年第一学期',
      dayOfWeek: 3, period: 2, course: '高等数学', teacher: '张老师',
      location: 'A101', weeks: '每周', credit: 3
    },
    {
      id: 'tt3', className: '计算机1班', term: '2025-2026学年第一学期',
      dayOfWeek: 3, period: 5, course: '大学英语', teacher: '李老师',
      location: 'B202', weeks: '每周', credit: 2
    }
  ],
  settings: { workspaceClass: '计算机1班', semesterLabel: '2025-2026学年第一学期' }
}

const numOf = (res, label) => (res.numbers.find(n => n.label === label) || {}).value

describe('注册表本身的形状', () => {
  it('id 唯一，且每个工具都有给人看的说明与参数表', () => {
    const ids = READ_TOOLS.map(t => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const t of READ_TOOLS) {
      expect(t.label, t.id).toBeTruthy()
      expect(t.desc, t.id).toBeTruthy()
      // 参数表可以是空的（task.summary 就没有参数），但必须**存在**且是数组
      expect(Array.isArray(t.params), t.id).toBe(true)
      expect(Array.isArray(t.keywords) && t.keywords.length > 0, t.id).toBe(true)
      expect(typeof t.run, t.id).toBe('function')
      expect(findTool(t.id)).toBe(t)
    }
  })

  it('每个工具在正常输入下都返回统一信封（走 runTool，顺便钉住「永不抛」）', () => {
    for (const t of READ_TOOLS) {
      const args = t.id === 'student.lookup' ? { name: '张伟' } : { className: '计算机1班' }
      const r = runTool(t.id, STORE, args)
      expect(isToolResult(r), t.id).toBe(true)
    }
  })
})

describe('student.lookup', () => {
  it('查到了：正文带班级性别，实体带上姓名与班级', () => {
    const r = runTool('student.lookup', STORE, { name: '张伟' })
    expect(r.ok).toBe(true)
    expect(r.text).toContain('计算机1班')
    expect(r.entities).toEqual(['张伟', '计算机1班'])
    expect(r.meta.id).toBe('s1')
  })
  it('查不到：fail + 可执行的下一步提示（不是一句干报错）', () => {
    const r = runTool('student.lookup', STORE, { name: '不存在的人' })
    expect(r.ok).toBe(false)
    expect(r.hint).toBeTruthy()
  })
  it('缺参数：fail，不抛', () => {
    expect(runTool('student.lookup', STORE, {}).ok).toBe(false)
  })
})

describe('class.score：每生每科取最新后聚合', () => {
  it('计算机1班的数字对得上（40 与 90 两科次：平均得分率 65%、及格率 50%）', () => {
    const r = runTool('class.score', STORE, { className: '计算机1班' })
    expect(r.ok).toBe(true)
    expect(numOf(r, '参与统计')).toBe(2)
    expect(numOf(r, '平均得分率')).toBe(65)
    expect(numOf(r, '及格率')).toBe(50)
    expect(numOf(r, '不及格')).toBe(1)
    expect(r.entities).toEqual(['计算机1班'])
  })
  it('别人班的成绩不会被算进来（计算机2班只有一条 100 分）', () => {
    const r = runTool('class.score', STORE, { className: '计算机2班' })
    expect(numOf(r, '参与统计')).toBe(1)
    expect(numOf(r, '及格率')).toBe(100)
    expect(numOf(r, '不及格')).toBe(0)
  })
  it('班级名对不上 → fail + 提示', () => {
    const r = runTool('class.score', STORE, { className: '不存在的班' })
    expect(r.ok).toBe(false)
    expect(r.hint).toBeTruthy()
  })
})

describe('class.attendance', () => {
  it('按类型计数，且旧 schema（status/date）也算得对', () => {
    const r = runTool('class.attendance', STORE, { className: '计算机1班' })
    expect(r.ok).toBe(true)
    // a1 缺勤、a2 迟到、a3 请假（旧字段）—— a4 是别的班
    expect(numOf(r, '考勤异常总数')).toBe(3)
    expect(numOf(r, '缺勤')).toBe(1)
    expect(numOf(r, '迟到')).toBe(1)
    expect(numOf(r, '请假')).toBe(1)
  })
  it('没有异常记录时是 ok，不是 fail（「没有」是一种事实）', () => {
    const r = runTool('class.attendance', STORE, { className: '计算机3班' })
    expect(r.ok).toBe(true)
    expect(r.text).toContain('没有')
  })
})

describe('class.talks', () => {
  it('总数/待回访/逾期/涉及人数 都来自 talkStats 口径', () => {
    const r = runTool('class.talks', STORE, { className: '计算机1班' })
    expect(r.ok).toBe(true)
    expect(numOf(r, '谈话总数')).toBe(2)
    expect(numOf(r, '待回访')).toBe(1)
    expect(numOf(r, '逾期回访')).toBe(1)
    expect(numOf(r, '涉及学生')).toBe(2)
  })
})

describe('timetable 工具', () => {
  it('当天课程返回课程、地点、教师与节次', () => {
    const r = runTool('timetable.day', STORE, { className: '计算机1班', day: 3, part: 'afternoon' })
    expect(r.ok).toBe(true)
    expect(r.text).toContain('大学英语')
    expect(r.text).toContain('B202')
    expect(r.text).not.toContain('高等数学')
  })

  it('课程查询不跨班；学分汇总按课程去重', () => {
    const course = runTool('timetable.course', STORE, { course: '高等数学', className: '计算机1班' })
    expect(course.ok).toBe(true)
    expect(course.text).toContain('A101')
    const credits = runTool('timetable.credits', STORE, { className: '计算机1班' })
    expect(credits.ok).toBe(true)
    expect(numOf(credits, '总学分')).toBe(5)
  })
})

describe('runTool：永不抛', () => {
  it('不认识的工具 → fail（不是抛，也不是静默当没事）', () => {
    const r = runTool('nope.nope', STORE, {})
    expect(r.ok).toBe(false)
    expect(r.toolId).toBe('nope.nope')
  })
  it('工具内部抛异常 → 收口成 fail，异常原文留在 error 里', () => {
    const boom = { get students () { throw new Error('数据坏了') } }
    const r = runTool('class.attendance', boom, { className: '计算机1班' })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('数据坏了')
  })
})

describe('两级路由：把工具表裁到 3B 放得下', () => {
  it('问考勤 → 考勤工具排第一', () => {
    expect(candidatesFor('这个班考勤怎么样')[0].id).toBe('class.attendance')
  })
  it('问成绩 → 成绩工具排第一', () => {
    expect(candidatesFor('机械1班平均分多少')[0].id).toBe('class.score')
  })
  it('问谈话 → 谈话工具排第一', () => {
    expect(candidatesFor('谈心谈话的回访跟上了吗')[0].id).toBe('class.talks')
  })
  it('一个关键词都不命中 → 给默认的一小撮，不是全表', () => {
    const c = candidatesFor('今天天气怎么样', { max: 2 })
    expect(c).toHaveLength(2)
  })
  it('max 是硬上限', () => {
    expect(candidatesFor('成绩 考勤 谈话 学生', { max: 1 })).toHaveLength(1)
    expect(candidatesFor('随便', { max: 3 })).toHaveLength(3)
  })

  it('复杂问题：给**全部**候选（比较 / 趋势要跨两个对象或跨时段）', () => {
    // 「男生和女生的考勤对比」在关键词上只命中考勤一个 —— 而工具都是按**班级**查的，
    // 模型拿到单一工具时，另一侧没有可用的手，只能反复失败或干脆编。
    const q = '男生和女生的考勤对比'
    const simple = candidatesFor(q)
    const complex = candidatesFor(q, { complex: true })
    expect(complex.length).toBeGreaterThan(simple.length)
    expect(complex).toHaveLength(READ_TOOLS.length)
    // 顺序不变：命中多的仍在前面（放宽的是"有没有别的手"，不是"谁排第一"）
    expect(complex[0].id).toBe('class.attendance')
    expect(complex.slice(0, simple.length).map(t => t.id)).toEqual(simple.map(t => t.id))
  })

  it('复杂档不改变简单档的行为（同一个问句、同一个上限 → 同一个结果）', () => {
    expect(candidatesFor('这个班考勤怎么样', { max: 5 })).toEqual(candidatesFor('这个班考勤怎么样'))
    expect(candidatesFor('随便', { max: 3, complex: false })).toHaveLength(3)
  })
})

describe('alert.scan / task.summary', () => {
  it('班级名对不上 → fail + 提示（不静默返回全校结果）', () => {
    const r = runTool('alert.scan', STORE, { className: '不存在的班' })
    expect(r.ok).toBe(false)
    expect(r.hint).toBeTruthy()
  })

  it('预警扫描在数据不全的 store 上也不抛（走 runTool 的统一收口）', () => {
    // 真实的 alertRules 会读很多集合；这里的 fixture 只给了一部分。
    // 要么算出结果、要么如实报错，**不许抛**——这条正是 runTool 存在的理由。
    const r = runTool('alert.scan', STORE, {})
    expect(isToolResult(r)).toBe(true)
  })

  it('任务总览：数字与完成率都来自 taskOverview', () => {
    const tasks = [
      { id: 'k1', status: 'todo' },
      { id: 'k2', status: 'todo' },
      { id: 'k3', status: 'doing' },
      { id: 'k4', status: 'done' }
    ]
    const r = runTool('task.summary', { tasks }, {})
    expect(r.ok).toBe(true)
    expect(numOf(r, '任务总数')).toBe(4)
    expect(numOf(r, '待办')).toBe(2)
    expect(numOf(r, '进行中')).toBe(1)
    expect(numOf(r, '已完成')).toBe(1)
    expect(numOf(r, '完成率')).toBe(25)
  })

  it('一条任务都没有时完成率是 null（不是 0 —— 0 会被当成"一件都没做完"）', () => {
    const r = runTool('task.summary', { tasks: [] }, {})
    expect(r.ok).toBe(true)
    expect(r.numbers.find(n => n.label === '完成率')).toBeUndefined()
  })
})

/**
 * 模型主笔 backlog（2026-11-20）：电话 / 心理 / 家庭三个查询工具。
 * 锁三件事：数字与文案来自同一份字段口径、没有记录时如实说"没有"、
 * 名册里没有这个人时给 fail + 提示（而不是编一个电话）。
 */
describe('student.contact / psych.profile / finance.family', () => {
  it('家长电话：档案登记的号码 + 电话联系次数与最近一次', () => {
    const r = runTool('student.contact', STORE, { studentName: '张伟' })
    expect(r.ok).toBe(true)
    expect(r.text).toContain('13900139000')
    expect(r.text).toContain('2026-03-10')
    expect(numOf(r, '电话联系次数')).toBe(2)
  })

  it('家长电话：没登记号码时如实说，不编', () => {
    const r = runTool('student.contact', STORE, { studentName: '李四' })
    expect(r.ok).toBe(true)
    expect(r.text).toContain('没有登记家长电话')
    expect(r.numbers).toEqual([])
  })

  it('家长电话：名册里没有的人 → fail + 提示', () => {
    const r = runTool('student.contact', STORE, { studentName: '王小明' })
    expect(r.ok).toBe(false)
    expect(r.hint).toBeTruthy()
  })

  it('心理摸排：最近一次的风险等级 + 危机口径 + 条数', () => {
    const r = runTool('psych.profile', STORE, { studentName: '张伟' })
    expect(r.ok).toBe(true)
    expect(r.text).toContain('高危')
    expect(r.text).toContain('当前属心理危机')
    expect(numOf(r, '摸排记录数')).toBe(2)
  })

  it('心理摸排：已缓解的记录不报危机；没有记录如实说', () => {
    const relieved = runTool('psych.profile', STORE, { studentName: '王五' })
    expect(relieved.ok).toBe(true)
    expect(relieved.text).toContain('已缓解')
    expect(relieved.text).not.toContain('危机')
    const none = runTool('psych.profile', STORE, { studentName: '赵六' })
    expect(none.ok).toBe(true)
    expect(none.text).toContain('没有心理摸排记录')
  })

  it('家庭困难：等级 / 状态 / 金额 / 条数；没有记录如实说', () => {
    const r = runTool('finance.family', STORE, { studentName: '张伟' })
    expect(r.ok).toBe(true)
    expect(r.text).toContain('特别困难')
    expect(r.text).toContain('已认定')
    expect(r.text).toContain('¥3000')
    expect(numOf(r, '困难/资助记录数')).toBe(1)
    const none = runTool('finance.family', STORE, { studentName: '赵六' })
    expect(none.ok).toBe(true)
    expect(none.text).toContain('没有家庭困难/资助记录')
  })

  it('两级路由：电话/心理/家庭的关键词都能选到对应工具', () => {
    expect(candidatesFor('张伟的家长电话是多少')[0].id).toBe('student.contact')
    expect(candidatesFor('张伟最近的心理摸排风险怎么样')[0].id).toBe('psych.profile')
    expect(candidatesFor('张伟的家庭困难认定等级是什么')[0].id).toBe('finance.family')
  })
})
