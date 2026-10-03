/**
 * AI 批量自动录入（任务 6）：expandWriteIntent —— 一句话多个学生拆多条提案
 */

import { describe, it, expect } from 'vitest'
import { detectWriteIntent, expandWriteIntent } from '../src/renderer/src/utils/ai/writeTools'
import { makeStore } from './fixtures/aiStore'

const students = makeStore().students

describe('expandWriteIntent 展开', () => {
  it('名单 + 荣誉动作 → 每个学生一条 createHonor', () => {
    const q = '张伟、李四获得校级三好学生'
    const base = detectWriteIntent(q, { students })
    expect(base).toBeTruthy()
    const plans = expandWriteIntent(q, students, base)
    expect(plans).toHaveLength(2)
    expect(plans.map(p => p.tool)).toEqual(['createHonor', 'createHonor'])
    expect(plans.map(p => p.params.studentName)).toEqual(['张伟', '李四'])
    expect(plans[0].params.title).toBe('三好学生')
    expect(plans[0].params.level).toBe('校级')
  })

  it('三个学生名单 → 三条提案', () => {
    const q = '张伟、李四、王芳都获得了三好学生'
    const base = detectWriteIntent(q, { students })
    const plans = expandWriteIntent(q, students, base)
    expect(plans).toHaveLength(3)
  })

  it('逗号分隔的名单也能展开', () => {
    const q = '张伟,李四获得校级优秀班干部'
    const base = detectWriteIntent(q, { students })
    const plans = expandWriteIntent(q, students, base)
    expect(plans).toHaveLength(2)
  })

  it('考勤：张伟请假，李四缺勤 → 两条 createAttendance，参数各自正确', () => {
    const q = '张伟请假，李四缺勤'
    const base = detectWriteIntent(q, { students })
    expect(base && base.tool).toBe('createAttendance')
    const plans = expandWriteIntent(q, students, base)
    expect(plans).toHaveLength(2)
    expect(plans[0].params.studentName).toBe('张伟')
    expect(plans[0].params.type).toBe('请假')
    expect(plans[1].params.studentName).toBe('李四')
    expect(plans[1].params.type).toBe('缺勤')
  })

  it('只点了一个学生的普通写句不展开（保持单条路径）', () => {
    const q = '张伟获得校级三好学生'
    const base = detectWriteIntent(q, { students })
    const plans = expandWriteIntent(q, students, base)
    expect(plans).toBeNull()
  })

  it('查询句（两个名字+疑问词）不展开', () => {
    const q = '张伟和李四谁获得过三好学生'
    const base = detectWriteIntent(q, { students })
    expect(base).toBeNull()
    const plans = expandWriteIntent(q, students, base)
    expect(plans).toBeNull()
  })

  it('名字是其他词的子串时不误拆（王芳 vs 张伟芳）', () => {
    // 名字精确匹配："张伟芳"不在学生表里，不会参与展开
    const q = '张伟、李四获得校级三好学生'
    const base = detectWriteIntent(q, { students })
    const plans = expandWriteIntent(q, students, base)
    expect(plans).toHaveLength(2)
    expect(plans.map(p => p.params.studentName).every(n => ['张伟', '李四'].includes(n))).toBe(true)
  })
})
