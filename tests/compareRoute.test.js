/**
 * B-9：/compare 不再手写进 router/index.js，而是归属 students 域。
 *
 * 原状态的问题不是"班干部能看到学生对比"（身份守卫本来就靠兜底规则挡住了），
 * 而是这条路由没有 domainId —— 它游离在域过滤、身份矩阵和菜单归属之外，
 * 靠几句兜底逻辑维持正确。并进域之后由 students: ['counselor'] 直接判定。
 */
import { describe, it, expect } from 'vitest'
import { getRoutes } from '../src/renderer/src/domains/registry.js'
import '../src/renderer/src/domains/students/domain.js'

describe('学生对比路由归属', () => {
  it('/compare 由 students 域声明，并带上 domainId 供守卫判定', () => {
    const routes = getRoutes({ edition: 'counselor' })
    const compare = routes.find((route) => route.path === '/compare')
    expect(compare).toBeTruthy()
    expect(compare.meta.domainId).toBe('students')
    expect(compare.meta.activeMenu).toBe('/students')
  })

  it('域声明后仍能从路由表找到学生档案本页（没有把原路由挤掉）', () => {
    const routes = getRoutes({ edition: 'counselor' })
    expect(routes.some((route) => route.path === '/students')).toBe(true)
    expect(routes.some((route) => route.path === '/students/:id')).toBe(true)
  })
})
