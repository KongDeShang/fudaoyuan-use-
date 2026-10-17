import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { previousPagePath, recordPageNavigation } from '../src/renderer/src/utils/navigationHistory.js'

const read = (path) => readFileSync(fileURLToPath(new URL('../' + path, import.meta.url)), 'utf8')

describe('N4 · 返回上一页', () => {
  it('只记录可见页面级路由，第二次页面切换后得到上一页', () => {
    const allowed = new Set(['/home', '/students', '/tasks'])

    expect(recordPageNavigation('/home', allowed)).toBe(false)
    expect(previousPagePath.value).toBe('')
    expect(recordPageNavigation('/hidden', allowed)).toBe(false)
    expect(previousPagePath.value).toBe('')
    expect(recordPageNavigation('/students?from=cmd', allowed)).toBe(true)
    expect(previousPagePath.value).toBe('/home')
    expect(recordPageNavigation('/students', allowed)).toBe(false)
    expect(previousPagePath.value).toBe('/home')
    expect(recordPageNavigation('/tasks', allowed)).toBe(true)
    expect(previousPagePath.value).toBe('/students')
  })

  it('App 记录页面级跳转，顶栏提供返回按钮', () => {
    const app = read('src/renderer/src/App.vue')
    const header = read('src/renderer/src/components/layout/AppHeader.vue')

    expect(app).toContain('recordPageNavigation(path, visiblePaths)')
    expect(header).toContain('previousPagePath')
    expect(header).toContain('goBackPage')
    expect(header).toContain("previousPageLabel || '上一页'")
    expect(header).toContain('router.push(previousPagePath.value)')
  })
})
