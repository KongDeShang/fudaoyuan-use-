import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * S1-1：命令面板（共享外壳的全局检索入口）必须按 viewerRole + 访问矩阵过滤，
 * 不能成为绕过菜单层权限的通道（P0-1 / P0-2 / P1-1）。
 *
 * 这是源码断言守卫：CommandPalette.vue 本身无法在纯单测里直接实例化 computed，
 * 所以这里钉住「实现必须走的通道」，配合 tests/accessControl.test.js 的矩阵口径
 * 一起构成回归防线（后者验证集合→模块换算，前者验证命令面板真的接入了过滤）。
 */

const read = (p) => readFileSync(fileURLToPath(new URL('../../src/renderer/src/' + p, import.meta.url)), 'utf8')

describe('S1-1 命令面板角色过滤 · 源码守卫', () => {
  it('CommandPalette 引入了 viewerRole 与 COLLECTION_TO_MODULE', () => {
    const src = read('components/CommandPalette.vue')
    expect(src).toContain('viewerRole')
    expect(src).toContain('COLLECTION_TO_MODULE')
    expect(src).toContain('canAccessDomain')
  })

  it('基础命令按角色过滤：写入口标 counselorOnly/module，且 commandItems 走 commandVisible', () => {
    const src = read('components/CommandPalette.vue')
    expect(src).toContain("module: 'import-center'")
    expect(src).toContain('counselorOnly: true')
    expect(src).toContain('commandVisible')
    expect(src).toContain('BASE_COMMAND_ITEMS.filter(commandVisible)')
  })

  it('内容检索先按集合→模块换算并过 canAccessDomain，不能直接全表扫', () => {
    const src = read('components/CommandPalette.vue')
    expect(src).toContain('const moduleId = COLLECTION_TO_MODULE[source.key] || source.key')
    expect(src).toContain('if (!canAccessDomain(moduleId)) continue')
  })

  it('学生检索只对可看档案的角色开放，student/无职务班干部不反查学生姓名学号', () => {
    const src = read('components/CommandPalette.vue')
    expect(src).toContain("if (!canAccessDomain('students')) return []")
  })
})
