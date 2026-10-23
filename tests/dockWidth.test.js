import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  DOCK_DEFAULT_WIDTH,
  DOCK_MIN_WIDTH,
  DOCK_MAX_WIDTH,
  clampDockWidth,
  nextDockWidth,
  readDockWidth,
  writeDockWidth
} from '../src/renderer/src/utils/dockWidth'

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')

describe('AI 抽屉宽度', () => {
  it('限制在 420–720，默认 440', () => {
    expect(DOCK_MIN_WIDTH).toBe(420)
    expect(DOCK_MAX_WIDTH).toBe(720)
    expect(DOCK_DEFAULT_WIDTH).toBe(440)
    expect(clampDockWidth(300)).toBe(420)
    expect(clampDockWidth(900)).toBe(720)
    expect(clampDockWidth('560')).toBe(560)
  })

  it('键盘步进 20px，左扩右收', () => {
    expect(nextDockWidth(440, 'ArrowLeft')).toBe(460)
    expect(nextDockWidth(440, 'ArrowRight')).toBe(420)
    expect(nextDockWidth(710, 'ArrowLeft')).toBe(720)
    expect(nextDockWidth(430, 'ArrowRight')).toBe(420)
    expect(nextDockWidth(600, 'Home')).toBe(420)
    expect(nextDockWidth(600, 'End')).toBe(720)
  })

  it('宽度记忆可读写，坏值回落到默认值', () => {
    const map = new Map()
    const storage = {
      getItem: key => map.get(key) ?? null,
      setItem: (key, value) => map.set(key, value)
    }
    expect(readDockWidth(storage)).toBe(440)
    writeDockWidth(560, storage)
    expect(readDockWidth(storage)).toBe(560)
    storage.setItem('edu-workbench.ai.dockWidth', 'oops')
    expect(readDockWidth(storage)).toBe(440)
  })

  it('抽屉真正使用动态宽度和可操作拖拽柄', () => {
    const dock = read('src/renderer/src/components/ai/AiDock.vue')
    expect(dock).toContain(':size="drawerSize"')
    expect(dock).toContain('class="ai-dock__resize"')
    expect(dock).toContain('role="separator"')
    expect(dock).toContain('@pointerdown="startResize"')
    expect(dock).toContain('@dblclick="resetWidth"')
    expect(dock).toContain('readDockWidth()')
    expect(dock).toContain('writeDockWidth(safe)')
  })
})
