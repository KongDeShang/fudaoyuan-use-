// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { appGlobal } from './helpers/mountView.js'

const older = {
  token: 'older', kind: 'rotated', name: 'older.json', mtimeMs: 1,
  bytes: 100, ok: true, summary: { rows: 3, labels: ['学生'] }, dir: 'C:/backups'
}
const latest = {
  token: 'latest', kind: 'latest', name: 'latest.json', mtimeMs: 2,
  bytes: 200, ok: true, summary: { rows: 5, labels: ['学生'] }, dir: 'C:/backups'
}

vi.mock('../../src/renderer/src/utils/recoveryFlow.js', () => ({
  scanForRecovery: vi.fn(async () => ({
    ok: true,
    items: [older, latest],
    dirs: ['C:/backups'],
    truncated: 0,
    hidden: 0
  })),
  restoreFromRecovery: vi.fn(async () => ({ ok: true })),
  dismissCandidate: vi.fn(() => true),
  clearDismissed: vi.fn(),
  kindLabel: vi.fn(() => '最新备份'),
  summarizeText: vi.fn(() => '5 条记录')
}))

const { default: RecoveryPrompt } = await import('../../src/renderer/src/components/RecoveryPrompt.vue')

describe('恢复提示只指向最新备份', () => {
  it('乱序返回两份时只列最新一份，旧份只报数量', async () => {
    const wrapper = mount(RecoveryPrompt, {
      props: { store: { getSnapshot: () => ({ students: [] }) } },
      global: appGlobal(),
      attachTo: document.body
    })
    await wrapper.vm.check()
    await flushPromises()
    await wrapper.vm.$nextTick()

    const text = document.body.textContent || ''
    expect(text).toContain('latest.json')
    expect(text).not.toContain('older.json')
    expect(text).toContain('1')
    expect(text).toContain('更旧的备份')
    wrapper.unmount()
  })
})
