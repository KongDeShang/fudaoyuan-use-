import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const SRC = readFileSync(
  fileURLToPath(new URL('../src/renderer/src/components/CommandPalette.vue', import.meta.url)),
  'utf8'
)

describe('N2 · 命令面板增强', () => {
  it('零输入状态分为最近访问、最近操作、常用操作，并共用键盘选择源', () => {
    expect(SRC).toContain('navigationRecentRoutes')
    expect(SRC).toContain("push('最近访问'")
    expect(SRC).toContain("push('最近操作'")
    expect(SRC).toContain("push('常用操作'")
    expect(SRC).toContain('const zeroItems = computed(() => zeroGroups.value.flatMap')
    expect(SRC).toContain('query.value.trim() ? flatResults.value : zeroItems.value')
    expect(SRC).toContain('const commandItems = computed')
    expect(SRC).toContain('打开 AI 助手')
  })

  it('最近操作写入 settings，并标脏持久化', () => {
    expect(SRC).toContain("const COMMAND_RECENT_KEY = 'commandRecentLabels'")
    expect(SRC).toContain('store.settings = { ...(store.settings || {}), [COMMAND_RECENT_KEY]: next }')
    expect(SRC).toContain("store.markDirty('settings')")
    expect(SRC).toContain('rememberCommand(item)')
  })

  it('搜索命中用安全分段高亮，不走 v-html', () => {
    expect(SRC).toContain('function highlightParts')
    expect(SRC).toContain('<mark v-if="part.hit" class="cmd__hit">')
    expect(SRC).not.toContain('v-html')
  })

  it('内容搜索覆盖更多业务域，并有总量与单域上限', () => {
    expect(SRC).toContain('const CONTENT_RESULT_LIMIT = 18')
    expect(SRC).toContain('const CONTENT_SOURCE_LIMIT = 3')
    for (const key of [
      'attendance', 'dorm', 'leave', 'discipline', 'warnhelp',
      'finance', 'honor', 'comp', 'party', 'org', 'focus',
      'psych', 'meeting', 'safety', 'policy'
    ]) {
      expect(SRC).toContain(`key: '${key}'`)
    }
  })

  it('搜索结果增加班级与快捷操作，动作能直接落到具体页面', () => {
    expect(SRC).toContain('const classResults = computed')
    expect(SRC).toContain('const actionResults = computed')
    expect(SRC).toContain("push('班级'")
    expect(SRC).toContain("push('快捷操作'")
    expect(SRC).toContain('openStudentTalk')
    expect(SRC).toContain('openStudentAttendance')
    expect(SRC).toContain('openStudentTask')
    expect(SRC).toContain('openClassStudents')
    expect(SRC).toContain("query: { student: student.name, add: '1' }")
  })

  it('快捷动作进入页面时能按学生定位或预填', () => {
    const talks = readFileSync(new URL('../src/renderer/src/views/Talks.vue', import.meta.url), 'utf8')
    const attendance = readFileSync(new URL('../src/renderer/src/views/Attendance.vue', import.meta.url), 'utf8')
    const tasks = readFileSync(new URL('../src/renderer/src/views/Tasks.vue', import.meta.url), 'utf8')
    expect(talks).toContain('route.query.student')
    expect(talks).toContain('openAddFor(String(student))')
    expect(attendance).toContain('route.query.student')
    expect(attendance).toContain('selectedStudentId.value = s.id')
    expect(tasks).toContain('route.query.student')
    expect(tasks).toContain('title: `跟进 ${student}`')
  })
})
