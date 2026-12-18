import { describe, it, expect, afterEach } from 'vitest'
import { buildExportConfirmText, exportWatermark, setExportMetaProvider } from '../src/renderer/src/utils/exportGuard'

afterEach(() => {
  setExportMetaProvider(() => ({ className: '', counselorName: '' }))
})

describe('导出治理（B1-2 · 2026-12-17）', () => {
  it('水印只包含班级名称与辅导员名称（B0-D3）', () => {
    setExportMetaProvider(() => ({ className: '机械2401班', counselorName: '孔老师' }))
    expect(exportWatermark()).toBe('机械2401班 · 孔老师')
  })

  it('水印缺一项时只显示另一项，都没有返回空串', () => {
    setExportMetaProvider(() => ({ className: '机械2401班' }))
    expect(exportWatermark()).toBe('机械2401班')
    setExportMetaProvider(() => ({ counselorName: '孔老师' }))
    expect(exportWatermark()).toBe('孔老师')
    setExportMetaProvider(() => ({}))
    expect(exportWatermark()).toBe('')
  })

  it('二次确认文案写清范围、条数、敏感字段、脱敏级别与水印', () => {
    setExportMetaProvider(() => ({ className: '机械2401班', counselorName: '孔老师' }))
    const text = buildExportConfirmText({
      scope: '谈心谈话（当前筛选）',
      count: 12,
      sensitiveFields: ['谈话内容', '研判'],
      masked: false
    })
    expect(text).toContain('导出范围：谈心谈话（当前筛选）')
    expect(text).toContain('导出条数：12 条')
    expect(text).toContain('含敏感字段：谈话内容、研判')
    expect(text).toContain('脱敏级别：未脱敏')
    expect(text).toContain('可见水印：机械2401班 · 孔老师')
    expect(text).toContain('「导出」日志')
  })

  it('无敏感字段与已脱敏级别的文案', () => {
    const text = buildExportConfirmText({ scope: '课程清单', count: 3, sensitiveFields: [], masked: true })
    expect(text).toContain('敏感字段：无')
    expect(text).toContain('脱敏级别：已脱敏')
    expect(text).not.toContain('可见水印：')
  })
})
