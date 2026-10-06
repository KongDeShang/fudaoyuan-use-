import { describe, it, expect } from 'vitest'
import { buildCompareRows, COMPARE_COLUMNS } from '../src/renderer/src/utils/compareScore'

/**
 * 2.5 学生横向对比 —— 纯函数口径测试。
 * 关键点：数字与档案页同源（同口径），排名是全班/全专业真实名次。
 */

const students = [
  { id: 's1', name: '张三', gender: '男', class: '机械24-1', major: '机械设计制造及其自动化' },
  { id: 's2', name: '李四', gender: '女', class: '机械24-1', major: '机械设计制造及其自动化' },
  { id: 's3', name: '王五', gender: '男', class: '机械24-2', major: '机械设计制造及其自动化' }
]

// 张三：高数90(4学分) 及格；李四：高数60(4学分) 及格；王五：高数50(4学分) 不及格+补考70
const scores = [
  { studentName: '张三', subject: '高等数学', score: 90, credit: 4, examName: '2024-2025学年第一学期期中' },
  { studentName: '李四', subject: '高等数学', score: 60, credit: 4, examName: '2024-2025学年第一学期期中' },
  { studentName: '王五', subject: '高等数学', score: 50, credit: 4, examName: '2024-2025学年第一学期期末' },
  { studentName: '王五', subject: '高等数学', score: 70, credit: 4, examName: '2024-2025学年第一学期补考' }
]

const attendance = [
  { studentName: '张三', type: '请假' },            // 请假不算异常
  { studentName: '李四', type: '缺勤' },            // 异常
  { studentName: '王五', type: '迟到' }             // 异常
]

const talks = [
  { studentName: '张三' }, { studentName: '张三' }, { studentName: '李四' }
]

const honor = [
  { studentName: '李四' }, { studentName: '李四' }
]

const warnhelp = [
  { studentName: '王五', level: '红色预警' },
  { studentName: '李四', level: '黄色预警' }
]

const psych = [
  { studentName: '王五', level: '危机' },
  { studentName: '李四', level: '关注', relieved: true }
]

const focus = [{ studentName: '张三' }]

const rows = buildCompareRows({ students, scores, zongce: [], attendance, talks, honor, warnhelp, focus, psych })

describe('buildCompareRows（2.5 学生对比）', () => {
  it('输出行数与学生数一致，且每行带基础身份字段', () => {
    expect(rows).toHaveLength(3)
    expect(rows[0].name).toBe('张三')
    expect(rows[0].className).toBe('机械24-1')
    expect(rows[0].major).toContain('机械')
  })

  it('加权平均分与 GPA 按每科最新一次成绩算（补考及格覆盖首考）', () => {
    // 张三 90 → 加权 90、GPA 3.7；王五 补考 70 → 加权 70、GPA 1.7（scoreToGpa(70)=1.7）
    expect(rows[0].weightedAvg).toBeCloseTo(90, 5)
    expect(rows[0].gpa).toBeCloseTo(3.7, 5)
    expect(rows[2].weightedAvg).toBeCloseTo(70, 5)
    expect(rows[2].gpa).toBeCloseTo(1.7, 5)
  })

  it('班级/专业排名是全班真实名次（同班张1李2；王五在24-2班内第1）', () => {
    expect(rows[0].classRankScore).toBe(1)
    expect(rows[1].classRankScore).toBe(2)
    expect(rows[2].classRankScore).toBe(1)      // 24-2 班只有他自己
    expect(rows[0].majorRankScore).toBe(1)      // 同专业三人：90 > 70 > 60
    expect(rows[2].majorRankScore).toBe(2)
    expect(rows[1].majorRankScore).toBe(3)
  })

  it('考勤异常只数缺勤+迟到，请假不计', () => {
    expect(rows[0].absentCount).toBe(0)
    expect(rows[1].absentCount).toBe(1)
    expect(rows[2].absentCount).toBe(1)
  })

  it('谈话/荣誉按记录计数', () => {
    expect(rows[0].talkCount).toBe(2)
    expect(rows[1].talkCount).toBe(1)
    expect(rows[1].honorCount).toBe(2)
    expect(rows[2].honorCount).toBe(0)
  })

  it('预警取最后一条等级；心理危机/关注与缓解标记正确', () => {
    expect(rows[2].warnLevel).toBe('红色预警')
    expect(rows[1].warnLevel).toBe('黄色预警')
    expect(rows[0].warnLevel).toBe('')
    expect(rows[2].crisis).toBe(true)
    expect(rows[1].crisis).toBe(false)   // 已缓解
    expect(rows[1].watch).toBe(false)    // relieved 后不再计入关注
  })

  it('重点关注标记独立判定', () => {
    expect(rows[0].focusFlag).toBe(true)
    expect(rows[1].focusFlag).toBe(false)
  })

  it('列定义齐备，视角渲染所需字段都在', () => {
    const keys = COMPARE_COLUMNS.map(c => c.key)
    for (const k of keys) {
      expect(rows[0]).toHaveProperty(k)
    }
    expect(COMPARE_COLUMNS.find(c => c.key === 'absentCount').better).toBe('low')
  })

  it('空输入不崩溃（各集合缺失/空数组）', () => {
    const empty = buildCompareRows({ students: [], scores: undefined, attendance: null })
    expect(empty).toEqual([])
  })
})
