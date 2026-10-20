import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../src/renderer/src/${path}`, import.meta.url), 'utf8')

describe('全局交互一致性', () => {
  it('页面滚动位置按路径保存并在返回时恢复', () => {
    const app = read('App.vue')
    const students = read('views/Students.vue')
    expect(app).toContain('rememberScrollPosition(from.path, el.scrollTop)')
    expect(app).toContain('target.scrollTop = scrollPositionFor(to.path)')
    expect(students).toContain('onActivated(() => { ensureObserve() })')
    expect(students).not.toContain('onActivated(() => { resetPaging(); ensureObserve() })')
  })

  it('设置页自动保存只显示一个轻量状态，不重复弹成功 toast', () => {
    const settings = read('views/Settings.vue')
    const profile = read('components/settings/SettingsProfilePane.vue')
    expect(settings).toContain('settingsSaveText')
    expect(settings).toContain("settingsSaveState.value = 'saving'")
    expect(settings).toContain("settingsSaveState.value = 'saved'")
    const branch = settings.match(/if \(silent\) \{[\s\S]*?\} else \{[\s\S]*?\n {2}\}/)?.[0] || ''
    expect(branch).toContain('setTimeout')
    expect(branch).toContain("ElMessage.success('设置已保存')")
    expect(profile).toContain('{{ settingsSaveText }}')
    expect(profile).not.toContain('改动自动保存，无需点按钮')
  })

  it('设置搜索命中后高亮 1–2 秒', () => {
    const settings = read('views/Settings.vue')
    expect(settings).toContain('settings-card--flash')
    expect(settings).toContain('setTimeout(() => el.classList.remove(\'settings-card--flash\'), 2000)')
  })

  it('删除谈话、移除模板项、清空日志都走统一危险确认并说明后果', () => {
    const talks = read('views/Talks.vue')
    const tasks = read('views/Tasks.vue')
    const logs = read('views/Logs.vue')
    expect(talks).toContain('confirmDanger')
    expect(talks).toContain('删除后不能从操作日志撤销')
    expect(talks).not.toContain('ElMessageBox.confirm')
    expect(tasks).toContain('confirmDanger')
    expect(tasks).toContain("confirmButtonText: '移除'")
    expect(tasks).not.toContain('ElMessageBox.confirm')
    expect(logs).toMatch(/function clearLogs\(\)[\s\S]*?confirmDanger/)
    expect(logs).toContain('且无法撤销')
  })
})
