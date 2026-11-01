import { describe, it, expect } from 'vitest'
import {
  addHonorType,
  customHonorTypes,
  honorTypeOptions,
  removeHonorType
} from '../src/renderer/src/utils/honorTypes.js'
import { DATA_SHEETS } from '../src/renderer/src/utils/dataSheets.js'
import { mergeRows } from '../src/renderer/src/utils/importRows.js'

describe('自定义荣誉类型', () => {
  it('合并内置与自定义类型并稳定去重', () => {
    const settings = { honorCustomTypes: ['活动获奖', ' 活动获奖 ', '志愿服务荣誉'] }
    expect(customHonorTypes(settings)).toEqual(['活动获奖', '志愿服务荣誉'])
    const options = honorTypeOptions(settings)
    expect(options).toContain('三好学生')
    expect(options).toContain('活动获奖')
    expect(options.filter(item => item === '活动获奖')).toHaveLength(1)
  })

  it('新增类型会去除首尾空白并拒绝空值、内置重复和已有重复', () => {
    expect(addHonorType({}, '  活动获奖  ')).toMatchObject({
      ok: true,
      type: '活动获奖',
      settings: { honorCustomTypes: ['活动获奖'] }
    })
    expect(addHonorType({}, '   ')).toMatchObject({ ok: false })
    expect(addHonorType({}, '三好学生')).toMatchObject({ ok: false })
    expect(addHonorType({ honorCustomTypes: ['活动获奖'] }, '活动获奖')).toMatchObject({ ok: false })
  })

  it('内置类型和仍被记录引用的自定义类型不可删除', () => {
    expect(removeHonorType({ honorCustomTypes: ['活动获奖'] }, '三好学生')).toMatchObject({ ok: false })
    expect(removeHonorType({ honorCustomTypes: ['活动获奖'] }, '活动获奖', [{ type: '活动获奖' }])).toMatchObject({ ok: false })
    expect(removeHonorType({ honorCustomTypes: ['活动获奖'] }, '活动获奖', [{ type: '三好学生' }])).toMatchObject({
      ok: true,
      settings: { honorCustomTypes: [] }
    })
  })

  it('导入只接受内置或当前设置中已登记的自定义类型', () => {
    const students = [{ id: 's1', name: '张三', class: '机械2401班' }]
    const rows = [{
      studentName: '张三',
      type: '活动获奖',
      title: '院运动会团体一等奖',
      date: '2026-10-20'
    }]
    const unresolved = []
    expect(mergeRows(unresolved, rows, {
      sheet: DATA_SHEETS.honor,
      students,
      settings: {}
    }).skipped).toBe(1)

    const resolved = []
    expect(mergeRows(resolved, rows, {
      sheet: DATA_SHEETS.honor,
      students,
      settings: { honorCustomTypes: ['活动获奖'] }
    })).toMatchObject({ added: 1, skipped: 0 })
  })
})
