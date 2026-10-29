import { describe, it, expect } from 'vitest'
import { summarizeFormErrors } from '../src/renderer/src/utils/formErrors'

describe('summarizeFormErrors（表单错误摘要 · 批次 E）', () => {
  it('把 validate() 的 fields 对象摊平成可展示的 label/message 列表', () => {
    const err = {
      name: [{ message: '请输入姓名', fieldValue: '' }],
      phone: [{ message: '电话格式不正确' }]
    }
    const fields = [
      { key: 'name', label: '姓名' },
      { key: 'phone', label: '联系电话' }
    ]
    expect(summarizeFormErrors(err, fields)).toEqual([
      { key: 'name', label: '姓名', message: '请输入姓名' },
      { key: 'phone', label: '联系电话', message: '电话格式不正确' }
    ])
  })

  it('字段声明里没有 label 时退回 prop 名，不产出空 label', () => {
    const err = { custom: [{ message: '必填' }] }
    expect(summarizeFormErrors(err, [])).toEqual([
      { key: 'custom', label: 'custom', message: '必填' }
    ])
  })

  it('空错误对象给空列表（不抛错）', () => {
    expect(summarizeFormErrors(null, [])).toEqual([])
    expect(summarizeFormErrors({}, [{ key: 'a', label: 'A' }])).toEqual([])
  })
})
