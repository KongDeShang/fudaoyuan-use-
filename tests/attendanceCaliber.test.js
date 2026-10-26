import { describe, it, expect } from 'vitest'
import { METRICS, metricOf, calibersOf } from '../src/renderer/src/ai-core/schema.js'

/**
 * P4-2「口径 bug」：考勤指标在 O-2 之后统一叫「缺勤占比」，不再对外叫「出勤率」。
 * 写入方只登记异常、没有「到校」记录，分母不是「应出勤」，所以出勤率名不副实。
 * 这里锁住 schema.js 的指标登记与答案层 answerBuilders 同一套口径。
 */

describe('考勤指标口径：缺勤占比，不叫出勤率', () => {
  it('登记的是平均缺勤占比，公式读 monthAbsenceRate', () => {
    const m = METRICS.attendanceAvgAbsence
    expect(m.label).toBe('平均缺勤占比')
    expect(m.formula).toContain('monthAbsenceRate')
    expect(m.denominator).toContain('monthAbsenceRate')
  })

  it('登记的是缺勤占比高于 20%，与告警/答案阈值一致', () => {
    const m = METRICS.attendanceHighAbsence
    expect(m.label).toBe('缺勤占比高于 20% 的学生数')
    expect(m.formula).toBe('count(monthAbsenceRate > 20)')
  })

  it('考勤域不再有任何对外口径叫「出勤率」', () => {
    for (const m of calibersOf('attendance')) {
      expect(`${m.label} ${m.formula} ${m.denominator}`).not.toContain('出勤率')
      expect(m.formula).not.toContain('monthAttendanceRate')
    }
  })

  it('旧 id 已移除，metricOf 不再返回误导性口径', () => {
    expect(metricOf('attendanceAvgRate')).toBeNull()
    expect(metricOf('attendanceLow')).toBeNull()
  })
})
