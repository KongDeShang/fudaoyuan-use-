import { describe, it, expect } from 'vitest'
import { progressFromEvent } from '../src/renderer/src/utils/ai/progress.js'

describe('真实执行进度文案', () => {
  it('工具开始与完成都给出可读步骤', () => {
    expect(progressFromEvent({ type: 'tool-start', toolId: 'class.score' }).text).toBe('正在统计成绩')
    expect(progressFromEvent({ type: 'tool', toolId: 'class.attendance', ok: true }).text).toBe('已完成考勤核对')
    expect(progressFromEvent({ type: 'tool', toolId: 'class.talks', ok: false }).text).toBe('谈话记录这次没读到')
  })

  it('学习/预警/待办/学生各有一致的领域文案', () => {
    expect(progressFromEvent({ type: 'tool-start', toolId: 'student.lookup' }).text).toBe('正在读取学生档案')
    expect(progressFromEvent({ type: 'tool-start', toolId: 'alert.scan' }).text).toBe('正在扫描预警')
    expect(progressFromEvent({ type: 'tool-start', toolId: 'task.summary' }).text).toBe('正在汇总待办')
  })

  it('纠错和收口有独立文案', () => {
    expect(progressFromEvent({ type: 'invalid' }).text).toBe('正在重新理解问题')
    expect(progressFromEvent({ type: 'replan' }).text).toBe('正在重新规划查询步骤')
    expect(progressFromEvent({ type: 'reflect' }).text).toBe('正在核对并修正回答')
    expect(progressFromEvent({ type: 'final' }).text).toBe('正在整理回答')
  })

  it('未知工具不冒充具体领域', () => {
    expect(progressFromEvent({ type: 'tool-start', toolId: 'x.y' }).text).toBe('正在调用工具')
  })

  it('不把工具观察正文带进进度对象', () => {
    const p = progressFromEvent({
      type: 'tool',
      toolId: 'class.score',
      ok: true,
      observation: '张伟 78 分，丁一 52 分'
    })
    expect(p.text).toBe('已完成成绩统计')
    expect(JSON.stringify(p)).not.toContain('张伟')
    expect(JSON.stringify(p)).not.toContain('78')
  })
})
