// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  ensureGroupExpanded,
  pruneCollapsedGroups,
  toggleCollapsedGroup
} from '../src/renderer/src/utils/sidebarGroupState.js'

describe('侧栏分组折叠状态', () => {
  it('折叠与展开只返回新数组，不修改原状态', () => {
    const current = ['学生事务']
    expect(toggleCollapsedGroup(current, '工作台')).toEqual(['学生事务', '工作台'])
    expect(toggleCollapsedGroup(current, '学生事务')).toEqual([])
    expect(current).toEqual(['学生事务'])
  })

  it('重复名称去重，非字符串和空分组名被忽略', () => {
    expect(toggleCollapsedGroup(['工作台', '工作台', ''], '')).toEqual(['工作台'])
    expect(toggleCollapsedGroup([null, '系统'], '系统')).toEqual([])
  })

  it('路由进入某个分组时确保该组展开，但不改变其他折叠组', () => {
    expect(ensureGroupExpanded(['工作台', '学生事务'], '工作台')).toEqual(['学生事务'])
    expect(ensureGroupExpanded(['学生事务'], '工作台')).toEqual(['学生事务'])
  })

  it('分组因档位/注册变化消失时清理失效名称', () => {
    expect(pruneCollapsedGroups(['工作台', '已下线分组'], ['工作台', '系统'])).toEqual(['工作台'])
  })
})
