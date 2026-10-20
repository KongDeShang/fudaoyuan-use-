import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearScrollPositions,
  rememberScrollPosition,
  scrollPositionFor
} from '../src/renderer/src/utils/scrollMemory'

beforeEach(() => clearScrollPositions())

describe('页面滚动位置记忆', () => {
  it('按路径保存与恢复，首次访问回顶部', () => {
    expect(scrollPositionFor('/students')).toBe(0)
    rememberScrollPosition('/students', 480)
    expect(scrollPositionFor('/students')).toBe(480)
    expect(scrollPositionFor('/tasks')).toBe(0)
  })

  it('忽略空路径、非数字与负值', () => {
    rememberScrollPosition('', 100)
    rememberScrollPosition('/students', 'oops')
    rememberScrollPosition('/students', -40)
    expect(scrollPositionFor('')).toBe(0)
    expect(scrollPositionFor('/students')).toBe(0)
  })
})
