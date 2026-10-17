import { describe, it, expect } from 'vitest'
import { uniqueBatchIds, batchOptionIds, batchSelectedNames } from '../src/renderer/src/utils/batchSelection.js'

describe('C2 批量选择公共工具', () => {
  it('id 去重并忽略空值，顺序保持用户选择顺序', () => {
    expect(uniqueBatchIds(['s1', '', 's2', 's1', null, 's3'])).toEqual(['s1', 's2', 's3'])
  })

  it('从选项里取全选 id，同样去重', () => {
    expect(batchOptionIds([
      { id: 's1', name: '张伟' },
      { id: 's2', name: '李娜' },
      { id: 's1', name: '张伟' },
      { id: '', name: '空值' }
    ])).toEqual(['s1', 's2'])
  })

  it('按已选 id 反查学生姓名，不把失效 id 传给批量落库', () => {
    const options = [
      { id: 's1', name: '张伟' },
      { id: 's2', name: '李娜' },
      { id: 's3', name: '' }
    ]
    expect(batchSelectedNames(options, ['s2', 'ghost', 's2', 's3'])).toEqual(['李娜'])
  })
})
