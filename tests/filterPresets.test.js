// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { reactive } from 'vue'
import { useFilterPresets } from '../src/renderer/src/utils/useFilterPresets.js'

describe('常用筛选视图', () => {
  beforeEach(() => localStorage.clear())

  it('保存当前键并应用到另一个 ui 对象', () => {
    const ui = reactive({ filterClass: '计算机1班', filterType: '缺勤', tab: 'x' })
    const a = useFilterPresets('attendance', ui, ['filterClass', 'filterType'])
    const r = a.save('缺勤')
    expect(r.ok).toBe(true)
    ui.filterClass = ''
    ui.filterType = ''
    const b = useFilterPresets('attendance', ui, ['filterClass', 'filterType'])
    expect(b.presets.value).toHaveLength(1)
    b.apply(b.presets.value[0])
    expect(ui.filterClass).toBe('计算机1班')
    expect(ui.filterType).toBe('缺勤')
    expect(ui.tab).toBe('x')
  })

  it('同名覆盖而不是堆两份；空名字拒绝', () => {
    const ui = reactive({ filterClass: 'A' })
    const p = useFilterPresets('talks', ui, ['filterClass'])
    p.save('我的视图')
    ui.filterClass = 'B'
    p.save('我的视图')
    expect(p.presets.value).toHaveLength(1)
    expect(p.presets.value[0].values.filterClass).toBe('B')
    expect(p.save('')).toEqual({ ok: false, reason: '请给这个视图起个名字' })
  })
})
