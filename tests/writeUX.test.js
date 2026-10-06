/**
 * AI 写操作体验增强（任务 2）：
 *   ① 「截止下周五」等星期表达归一化（此前 map 缺 周五/星期五 等键 → 校验报错）
 *   ② 「旷课/逃课」口语记成缺勤
 *   ③ 空字段（没提取到）不触发 select/date 校验 —— 走 build 默认值
 */

import { describe, it, expect } from 'vitest'
import { detectWriteIntent } from '../src/renderer/src/utils/ai/writeTools'
import { validateWrite } from '../src/renderer/src/utils/ai/writeOps'
import { makeStore } from './fixtures/aiStore'

const store = makeStore()

describe('任务2：星期归一化', () => {
  it('「截止下周五」能归一成 YYYY-MM-DD 并过校验', () => {
    const p = detectWriteIntent('给我建一条待办《心理高危学生本周谈话》，截止下周五', store)
    expect(p && p.tool).toBe('createTask')
    expect(p.params.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('「下星期六截止」同样归一化', () => {
    const p = detectWriteIntent('建一条待办《收齐体检表》，下星期六截止', store)
    expect(p && p.tool).toBe('createTask')
    expect(p.params.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('任务2：考勤口语别名', () => {
  it('「张伟旷课了」→ 缺勤', () => {
    const p = detectWriteIntent('张伟旷课了', store)
    expect(p && p.tool).toBe('createAttendance')
    expect(p.params.type).toBe('缺勤')
  })

  it('「李四逃课」→ 缺勤', () => {
    const p = detectWriteIntent('李四逃课', store)
    expect(p && p.tool).toBe('createAttendance')
    expect(p.params.type).toBe('缺勤')
  })

  it('查询句不因别名误触发：「谁旷课了」不写考勤', () => {
    const p = detectWriteIntent('今天谁旷课了', store)
    expect(p).toBeNull()
  })
})

describe('回归：中文疑问词「吗/呢」不再被当作写意图', () => {
  // 守卫原先写的是 `吗\b|呢\b`。JS 的 \b 是 ASCII 词边界，汉字属 \W，
  // 「吗」后面无论跟汉字还是句尾都不构成边界 → 恒不匹配 → 「张伟今天请假了吗」
  // 这种最常见的问法会被抽成一条考勤写提案。
  it('「张伟今天请假了吗」是提问，不产生考勤提案', () => {
    expect(detectWriteIntent('张伟今天请假了吗', store)).toBeNull()
  })
  it('「李四今天缺勤了吗」同上', () => {
    expect(detectWriteIntent('李四今天缺勤了吗', store)).toBeNull()
  })
  it('「张伟旷课了吗」同上', () => {
    expect(detectWriteIntent('张伟旷课了吗', store)).toBeNull()
  })
  it('「张伟是不是迟到了呢」同上', () => {
    expect(detectWriteIntent('张伟是不是迟到了呢', store)).toBeNull()
  })
  it('对照：不带疑问词时仍能正常生成提案', () => {
    const p = detectWriteIntent('张伟今天请假', store)
    expect(p && p.tool).toBe('createAttendance')
  })
})

describe('任务2：空字段不误报', () => {
  it('谈话缺方式（没提到方式词）→ 正常生成提案，不报「方式」非法', () => {
    const p = detectWriteIntent('记一下：张伟今天谈了30分钟，状态不错', store)
    expect(p && p.tool).toBe('createTalk')
    const check = validateWrite(store, p)
    expect(check.ok).toBe(true)
  })

  it('缺日期时 build 兜底今天，校验不报日期格式错', () => {
    const p = detectWriteIntent('张伟获得校级三好学生', store)
    expect(p && p.tool).toBe('createHonor')
    const check = validateWrite(store, p)
    expect(check.ok).toBe(true)
  })
})
