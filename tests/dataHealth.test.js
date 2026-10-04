import { describe, it, expect } from 'vitest'
import { makeStore, emptyStore } from './fixtures/aiStore'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer'
import { runDataHealth, buildDataHealthDraft } from '../src/renderer/src/utils/ai/dataHealth'
import { wantsReport } from '../src/renderer/src/utils/ai/htmlReport'

describe('runDataHealth：学生档案必填与无主记录', () => {
  it('全部齐全 → 0 类问题，数据质量良好', () => {
    const store = makeStore()
    const r = runDataHealth(store)
    expect(r.totalStudents).toBe(4)
    // fixture 学生都带学号/紧急联系人/家庭情况，无主记录为 0
    expect(r.ok).toBe(true)
    expect(r.grade).toBe('数据质量良好')
    expect(r.studentIssues.every(i => i.count === 0)).toBe(true)
  })

  it('缺学号 / 缺紧急联系人电话 / 缺家庭情况 各归各类', () => {
    const store = makeStore({ students: [
      { name: '张伟', class: '计算机1班', studentNo: '', emergencyPhone: '139', family: { count: 2 } },
      { name: '李四', class: '计算机2班', studentNo: '2021003', emergencyPhone: '', family: { count: 0 } },
      { name: '王芳', class: '计算机2班', studentNo: '2021004', emergencyPhone: '138', family: null }
    ] })
    const r = runDataHealth(store)
    expect(r.totalStudents).toBe(3)
    expect(r.studentIssues[0]).toMatchObject({ label: '学号未填写', count: 1 })
    expect(r.studentIssues[1]).toMatchObject({ label: '紧急联系人电话未填写', count: 1 })
    expect(r.studentIssues[2]).toMatchObject({ label: '家庭情况未收集', count: 2 })
    // 学生换成 3 人后，默认集合里丁一等名字无法唯一关联 → 会多出无主记录
    // （模块 H 后口径更严：无主 = 无法唯一关联，而非仅名字为空）。只断言
    // 学生档案三类缺口各归各类，不再锁死 issueKinds 总数。
    expect(r.studentIssues.filter(i => i.count > 0)).toHaveLength(3)
    expect(r.issueKinds).toBeGreaterThanOrEqual(3)
    expect(r.grade).toBe('有待补全，建议尽快处理')
  })

  it('民族/年级的**写法**单独成项：裸年份、简称、字典外的民族', () => {
    const base = { emergencyPhone: '139', family: { count: 2 } }
    const r = runDataHealth(makeStore({ students: [
      { name: '张伟', class: '计算机1班', studentNo: '1', nation: '汉', grade: '2024', ...base },
      { name: '李四', class: '计算机2班', studentNo: '2', nation: '穿青人', grade: '2024-2025', ...base },
      { name: '王芳', class: '计算机2班', studentNo: '3', nation: '汉族', grade: '2021级', ...base }, // 字典外但写法正常
      { name: '赵敏', class: '计算机2班', studentNo: '4', nation: '', grade: '', ...base } // 没填 ≠ 写法不对
    ] }))
    const nation = r.studentIssues.find(i => i.label === '民族写法不在字典内')
    const grade = r.studentIssues.find(i => i.label.startsWith('年级写法不规范'))
    // 「汉」「穿青人」各算一条；「汉族」不算，「没填」也不算（那是"缺"，另有检查）
    expect(nation.count).toBe(2)
    expect(nation.names).toContain('张伟')
    expect(nation.names).toContain('李四')
    // 「2024」漏了「级」、「2024-2025」把学年当年级填；「2021级」正常（不拿 GRADES 当尺子）
    expect(grade.count).toBe(2)
    expect(grade.names).not.toContain('王芳')
    expect(grade.names).not.toContain('赵敏')
  })

  it('无主记录逐栏目统计（studentName 为空）', () => {
    const store = makeStore({ talks: [
      { id: 't1', studentName: '张伟' },
      { id: 't2', studentName: '' },
      { id: 't3' },
      { id: 't4', studentName: '  ' }
    ], scores: [{ id: 's1', studentName: '' }] })
    const r = runDataHealth(store)
    expect(r.totalOrphans).toBe(4)
    expect(r.orphanIssues).toContainEqual({ label: '谈心谈话', count: 3 })
    expect(r.orphanIssues).toContainEqual({ label: '成绩', count: 1 })
  })

  it('空 store → 不报错，提示先建学生档案', () => {
    const r = runDataHealth(emptyStore())
    expect(r.totalStudents).toBe(0)
    const d = buildDataHealthDraft(r)
    expect(d.lines.join('\n')).toContain('还没有学生档案')
  })
})

describe('buildDataHealthDraft / answerQuestion 端到端', () => {
  it('齐全时：逐项 ✅ + 未发现缺口', () => {
    const r = runDataHealth(makeStore())
    const d = buildDataHealthDraft(r)
    expect(d.lines[0]).toBe('数据体检 · 本机数据算出')
    expect(d.lines.join('\n')).toContain('学号未填写：全部齐全')
    expect(d.lines.join('\n')).toContain('未发现缺口')
    expect(d.refs[0].route).toBe('/students')
  })

  it('缺口的名单带班级标识，且超 4 人截断', () => {
    const students = []
    for (let i = 1; i <= 6; i++) students.push({ name: `学生${i}`, class: `24安全${i % 2 ? 1 : 2}班`, studentNo: '', emergencyPhone: '139', family: { count: 1 } })
    const r = runDataHealth(makeStore({ students }))
    const d = buildDataHealthDraft(r)
    expect(d.lines.join('\n')).toContain('学生1（24安全1班）')
    expect(d.lines.join('\n')).toContain('另有 2 人')
  })

  it('「数据体检」意图直接命中并出报告', () => {
    const store = makeStore()
    const a = answerQuestion('做一次数据体检', store)
    expect(a.plain).toContain('数据体检 · 本机数据算出')
    expect(a.plain).toContain('体检范围：4 名学生')
    expect(a.refs.some(r => r.route === '/students')).toBe(true)
  })

  it('「数据健康」也是体检（不与心理/其他域抢词）', () => {
    const store = makeStore()
    const a = answerQuestion('我们的数据健康吗', store)
    expect(a.plain).toContain('数据体检')
  })

  it('体检缺口多时报告页可见（模块 2 联动）', () => {
    // 体检报告本身就是 7 行起（含逐项 ✅/⚠️）→ 正常触发报告页
    const bad = makeStore({ students: [
      { name: '张伟', class: '计算机1班', studentNo: '', emergencyPhone: '', family: null },
      { name: '李四', class: '计算机2班', studentNo: '', emergencyPhone: '', family: null },
      { name: '王芳', class: '计算机2班', studentNo: '', emergencyPhone: '', family: null }
    ] })
    const a = answerQuestion('数据体检', bad)
    expect(wantsReport({ authority: a.text })).toBe(true)
  })
})
