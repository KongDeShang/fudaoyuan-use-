/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 对话回滚（rollbackTo）：从某一条助手消息往后全部删掉，保留这一条及其之前。
 *
 * 要钉的是**边界**而不是按钮：
 *   · 保留范围：目标消息及之前一条不少，其后一条不多；
 *   · 落盘：会话记录跟着截短（否则重开 App 回滚就白做了）；
 *   · 生成中不受理：打字机正往"将要被删掉"的消息上写字，此刻截断会留半截；
 *   · 取消不生效：确认框点「取消」时一个字都不能动；
 *   · 最后一条没有回滚可言、找不到的消息也不该报"成功"。
 */

vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__mockStore
}))

vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), warning: vi.fn(), info: vi.fn(), error: vi.fn() },
  ElMessageBox: { confirm: vi.fn(() => Promise.resolve()) }
}))

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => false,
  llmStatus: async () => ({ state: 'unavailable', currentTierId: 'light' }),
  llmGenerate: async () => ({ ok: false }),
  llmLoad: async () => ({ ok: false, error: '测试不加载模型' }),
  llmCancel: async () => false,
  llmListModels: async () => ({ ok: true, tiers: [], current: 'light' })
}))

import { messages, busy, rollbackTo } from '../src/renderer/src/utils/ai/chatSession'
import { ElMessageBox } from 'element-plus'

const userMsg = (id, content) => ({ id, role: 'user', content, time: '10:00' })
const assistMsg = (id, authority) => ({
  id, role: 'assistant', authority, shown: authority, content: '', narration: 'none', narrationLabel: '', time: '10:01'
})

beforeEach(() => {
  const store = makeStore()
  store.conversations = []
  store.markDirty = () => {}
  globalThis.__mockStore = store
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  messages.value = []
  busy.value = false
})

describe('对话回滚：保留到目标消息，其后删干净', () => {
  it('滚到第 2 条：保留 1-2，3-4 消失，且落盘后的会话记录同步截短', async () => {
    messages.value = [
      userMsg(1, '这个班考勤怎么样'),
      assistMsg(2, '本月出勤 96%'),
      userMsg(3, '那缺勤的是谁'),
      assistMsg(4, '缺勤名单：张伟、李四')
    ]
    const r = await rollbackTo(2)
    expect(r.ok).toBe(true)
    expect(messages.value.map(m => m.id)).toEqual([1, 2])
    const stored = globalThis.__mockStore.conversations[0]
    expect(stored).toBeTruthy()
    expect(stored.messages.map(m => m.id)).toEqual([1, 2])
  })

  it('点「取消」：一条都不动，也不落盘', async () => {
    messages.value = [
      userMsg(1, '问一'),
      assistMsg(2, '答一'),
      userMsg(3, '问二'),
      assistMsg(4, '答二')
    ]
    ElMessageBox.confirm.mockRejectedValueOnce(new Error('cancel'))
    const r = await rollbackTo(2)
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('cancelled')
    expect(messages.value.map(m => m.id)).toEqual([1, 2, 3, 4])
    expect(globalThis.__mockStore.conversations).toEqual([])
  })

  it('生成中不受理：busy 时原样返回，消息一个不少', async () => {
    messages.value = [userMsg(1, '问一'), assistMsg(2, '答一'), userMsg(3, '问二')]
    busy.value = true
    const r = await rollbackTo(2)
    expect(r.ok).toBe(false)
    expect(messages.value).toHaveLength(3)
    busy.value = false
  })

  it('目标已是最后一条：没有可回滚的内容，不弹确认、不删', async () => {
    messages.value = [userMsg(1, '问一'), assistMsg(2, '答一')]
    const spy = vi.spyOn(ElMessageBox, 'confirm')
    const r = await rollbackTo(2)
    expect(r.ok).toBe(false)
    expect(spy).not.toHaveBeenCalled()
    expect(messages.value).toHaveLength(2)
  })

  it('找不到目标消息：如实说不在会话里', async () => {
    messages.value = [userMsg(1, '问一'), assistMsg(2, '答一')]
    const r = await rollbackTo(999)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('不在会话里')
  })
})
