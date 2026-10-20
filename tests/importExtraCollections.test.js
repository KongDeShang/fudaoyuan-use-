import { describe, it, expect } from 'vitest'
import { DATA_SHEETS } from '../src/renderer/src/utils/dataSheets.js'
import { mergeRows } from '../src/renderer/src/utils/importRows.js'

const STUDENTS = [
  { id: 's1', studentNo: '2024001', name: '张三', class: '计算机1班' },
  { id: 's2', studentNo: '2024002', name: '李四', class: '计算机1班' }
]

function run(sheet, rows, target = []) {
  const stat = mergeRows(target, rows, { sheet, students: STUDENTS, detail: true })
  return { target, stat }
}

describe('新增导入集合', () => {
  it('综测：认人、数字归一、同学生同学生更新', () => {
    const { target, stat } = run(DATA_SHEETS.zongce, [{
      studentNo: '2024001', studentName: '张三', term: '2025-2026学年第一学期',
      total: '86', grade: '良好', moral: '18', academic: '30', physical: '12',
      aesthetic: '8', labor: '9', innovation: '9'
    }])
    expect(stat.added).toBe(1)
    expect(target[0]).toMatchObject({
      studentName: '张三', studentId: 's1', total: 86,
      moral: 18, academic: 30, physical: 12, aesthetic: 8, labor: 9, innovation: 9
    })
    const again = run(DATA_SHEETS.zongce, [{
      studentNo: '2024001', term: '2025-2026学年第一学期', total: '90', grade: '优秀'
    }], target)
    expect(again.stat.updated).toBe(1)
    expect(target).toHaveLength(1)
    expect(target[0].total).toBe(90)
  })

  it('资助：金额转数字，类型与等级联动校验', () => {
    const { target, stat } = run(DATA_SHEETS.finance, [{
      studentNo: '2024001', name: '张三', type: '困难补助', level: '一般困难',
      basis: '低收入家庭', amount: '2000', date: '2026-10-08', status: '已认定'
    }])
    expect(stat.added).toBe(1)
    expect(target[0]).toMatchObject({ studentId: 's1', amount: 2000, type: '困难补助' })

    const bad = run(DATA_SHEETS.finance, [{
      studentNo: '2024001', type: '困难补助', level: 'A等', date: '2026-10-08'
    }])
    expect(bad.stat.skipped).toBe(1)
    expect(bad.stat.skippedRows[0].reason).toContain('不匹配')
  })

  it('荣誉：等级按类型校验，单项类别只认固定词表', () => {
    const good = run(DATA_SHEETS.honor, [{
      studentNo: '2024001', type: '国家奖学金', level: '国家级',
      title: '2025年度国家奖学金', date: '2026-10-08'
    }])
    expect(good.stat.added).toBe(1)
    const bad = run(DATA_SHEETS.honor, [{
      studentNo: '2024001', type: '国家奖学金', level: '校级',
      title: '错误级别', date: '2026-10-08'
    }])
    expect(bad.stat.skipped).toBe(1)
  })

  it('科创赛事：无学生列，按名称+日期认一条', () => {
    const { target, stat } = run(DATA_SHEETS.comp, [{
      name: '数学建模', compClass: 'A1', level: '省级', organizer: '学会',
      date: '2026-09-10', status: '已结束'
    }])
    expect(stat.added).toBe(1)
    expect(target[0].name).toBe('数学建模')
    const again = run(DATA_SHEETS.comp, [{
      name: '数学建模', date: '2026-09-10', organizer: '新主办方'
    }], target)
    expect(again.stat.updated).toBe(1)
    expect(target[0].organizer).toBe('新主办方')
  })

  it('科创获奖与成果：挂学生、枚举校验、主键更新', () => {
    const awards = run(DATA_SHEETS.comp_awards, [{
      studentNo: '2024001', authorOrder: '第一作者', compName: '数学建模',
      awardLevel: '省级', awardGrade: '一等奖', date: '2026-09-10'
    }])
    expect(awards.target[0]).toMatchObject({ studentId: 's1', compName: '数学建模' })
    const badAward = run(DATA_SHEETS.comp_awards, [{
      studentNo: '2024001', compName: '数学建模', awardLevel: '世界级', date: '2026-09-10'
    }])
    expect(badAward.stat.skipped).toBe(1)

    const works = run(DATA_SHEETS.comp_works, [{
      studentNo: '2024002', type: '论文', title: '某论文', level: '校级', date: '2026-09-11'
    }])
    expect(works.target[0]).toMatchObject({ studentId: 's2', title: '某论文' })
    const badWork = run(DATA_SHEETS.comp_works, [{
      studentNo: '2024002', type: '小说', title: '某作品', date: '2026-09-11'
    }])
    expect(badWork.stat.skipped).toBe(1)
  })

  it('主键缺失与认人失败都跳过并给出行号原因', () => {
    const missingKey = run(DATA_SHEETS.comp, [{ name: '没有日期' }])
    expect(missingKey.stat.skipped).toBe(1)
    expect(missingKey.stat.skippedRows[0].line).toBe(2)
    const unknownStudent = run(DATA_SHEETS.finance, [{
      studentNo: '999', type: '困难补助', date: '2026-10-08'
    }])
    expect(unknownStudent.stat.skipped).toBe(1)
    expect(unknownStudent.stat.skippedRows[0].reason).toContain('999')
  })
})
