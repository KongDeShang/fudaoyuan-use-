import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const read = rel => readFileSync(new URL('../../' + rel, import.meta.url), 'utf8')

const businessViews = [
  ['Alumni', 'alumni-view'],
  ['Attendance', 'attendance-view'],
  ['CompareView', 'compare-view'],
  ['Comp', 'comp-view'],
  ['Discipline', 'discipline-view'],
  ['Dorm', 'dorm-view'],
  ['Feeds', 'feeds-view'],
  ['Finance', 'finance-view'],
  ['Focus', 'focus-view'],
  ['Graduate', 'graduate-view'],
  ['Honor', 'honor-view'],
  ['Leave', 'leave-view'],
  ['Logs', 'logs-view'],
  ['Meeting', 'meeting-view'],
  ['Org', 'org-view'],
  ['Party', 'party-view'],
  ['Pcontact', 'pcontact-view'],
  ['Policy', 'policy-view'],
  ['Psych', 'psych-view'],
  ['Reviews', 'reviews-view'],
  ['Safety', 'safety-view'],
  ['Stay', 'stay-view'],
  ['Talks', 'talks-view'],
  ['Timetable', 'timetable-view'],
  ['Warnhelp', 'warnhelp-view']
]

describe('管理型页面宽屏铺满', () => {
  it('常用业务页统一采用宽屏内容上限，不再固定 1200px', () => {
    for (const [file, className] of businessViews) {
      const source = read(`src/renderer/src/views/${file}.vue`)
      expect(source, `${file} 仍在固定 1200px`).not.toMatch(
        new RegExp(`\\.${className}\\s*\\{[^}]*max-width:\\s*1200px`)
      )
      expect(source, `${file} 未采用 wide 内容宽度`).toMatch(
        new RegExp(`\\.${className}\\s*\\{[^}]*max-width:\\s*var\\(--content-max-wide\\)`)
      )
    }
  })

  it('首页、设置与导入工作台使用各自更大的宽度', () => {
    expect(read('src/renderer/src/views/Home.vue')).toMatch(/\.home-view\s*\{[^}]*max-width:\s*var\(--content-max-wide\)/)
    expect(read('src/renderer/src/views/Settings.vue')).toMatch(/\.settings-view\s*\{[^}]*max-width:\s*var\(--content-max\)/)
    expect(read('src/renderer/src/views/ImportCenter.vue')).toMatch(/\.import-center-view\s*\{[^}]*max-width:\s*var\(--content-max\)/)
    expect(read('src/renderer/src/views/HelpCenter.vue')).toMatch(/\.help-view\s*\{[^}]*max-width:\s*var\(--content-max-reading\)/)
  })
})
