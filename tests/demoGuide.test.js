import { describe, it, expect } from 'vitest'
import {
  completeDemoGuideStep,
  demoGuideOf,
  demoGuideProgress,
  dismissDemoGuide,
  openDemoGuide
} from '../src/renderer/src/utils/demoGuide.js'

describe('demoGuide：演示演练清单状态', () => {
  it('settings 缺失或结构损坏时回落到完整默认值', () => {
    expect(demoGuideOf(undefined)).toEqual({ dismissed: false, steps: {} })
    expect(demoGuideOf({ demoGuide: null })).toEqual({ dismissed: false, steps: {} })
    expect(demoGuideOf({ demoGuide: 'x' })).toEqual({ dismissed: false, steps: {} })
    expect(demoGuideOf({ demoGuide: { dismissed: true } })).toEqual({ dismissed: true, steps: {} })
  })

  it('勾选步骤时返回新 settings 和新 steps，不就地修改原对象', () => {
    const settings = { demoGuide: { dismissed: false, steps: { tasks: true } } }
    const next = completeDemoGuideStep(settings, 'student')

    expect(next).not.toBe(settings)
    expect(next.demoGuide).not.toBe(settings.demoGuide)
    expect(next.demoGuide.steps).toEqual({ tasks: true, student: true })
    expect(settings.demoGuide.steps).toEqual({ tasks: true })
  })

  it('关闭与重新打开只改 dismissed，保留已完成步骤', () => {
    const settings = { demoGuide: { dismissed: false, steps: { student: true } } }
    const closed = dismissDemoGuide(settings)
    expect(closed.demoGuide.dismissed).toBe(true)
    expect(closed.demoGuide.steps).toEqual({ student: true })

    const reopened = openDemoGuide(closed)
    expect(reopened.demoGuide.dismissed).toBe(false)
    expect(reopened.demoGuide.steps).toEqual({ student: true })
  })

  it('按固定步骤顺序计算完成进度，非布尔脏数据不算完成', () => {
    const settings = { demoGuide: { steps: { student: true, tasks: 'yes', risk: false } } }
    expect(demoGuideProgress(settings, ['student', 'tasks', 'risk'])).toEqual({ done: 1, total: 3 })
  })
})
