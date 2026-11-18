import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 班委端 AI 单班作用域集成测试（2026-11-03 缺陷批 2）。
 *
 * 只在本会话以 EDU_APP_EDITION=cadre 跑 vitest 时执行（__APP_EDITION__ 由 Vite
 * 构建期注入，与 cadreSingleClass.test.js 同一模式）：
 *   EDU_APP_EDITION=cadre npx vitest run tests/aiCadreScope.test.js
 *
 * 钉住的契约：库中同时存在两个班的数据时，AI（规则层 + 模型兜底读取）对
 * 「其他班级」的提问不得带出任何跨班姓名与数据；对绑定班本身的提问照常可答。
 */

const cadreBuild = typeof __APP_EDITION__ === 'string' && __APP_EDITION__ === 'cadre'

vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__routeStore
}))

vi.mock('element-plus', () => ({
  ElMessage: { success: () => {}, warning: () => {}, info: () => {}, error: () => {} },
  ElMessageBox: { confirm: () => Promise.resolve(), prompt: () => Promise.resolve({ value: '' }) }
}))

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => true,
  llmStatus: async () => ({ state: 'ready', currentTierId: 'strong' }),
  llmGenerate: async () => ({ ok: false, error: '本用例不依赖模型' }),
  llmLoad: async () => ({ ok: false }),
  llmCancel: async () => false,
  llmListModels: async () => ({ ok: true, tiers: [{ id: 'strong', installed: true }], current: 'strong' })
}))

import { messages, busy, sendMessage } from '../src/renderer/src/utils/ai/chatSession'
import { buildProactiveSuggestions } from '../src/renderer/src/ai-core/proactiveSuggest'
import { resolveClassScope, scopedStoreForAi } from '../src/renderer/src/ai-core/classScope'
import { buildNameIndexFromRosters } from '../src/renderer/src/ai-core/studentRefs'

beforeEach(() => {
  // 两个班的真实形状数据（fixture 自带头两位 1 班、后两位 2 班）
  const store = makeStore({ settings: { cadreWorkspace: { name: '计算机1班' } } })
  store.conversations = []
  store.markDirty = () => {}
  globalThis.__routeStore = store
  messages.value = []
  busy.value = false
})

const lastAnswer = () => {
  const m = messages.value.filter((/** @type {any} */ x) => x.role === 'assistant').at(-1)
  return String((m && (m.authority || m.shown || '')) || '')
}

describe.skipIf(!cadreBuild)('班委端 AI 只答本班', () => {
  it('问绑定班学生：照常可答（作用域不能把本班也滤掉）', async () => {
    await sendMessage('张伟的电话是多少', { typewriter: { charDelay: 0 } })
    const a = lastAnswer()
    expect(a).toContain('13800000001')
  })

  it('问其他班的学生：不得带出跨班姓名与数据（只可说查不到）', async () => {
    await sendMessage('李四的成绩怎么样', { typewriter: { charDelay: 0 } })
    const a = lastAnswer()
    // 名字会因「回述用户原话」出现，但跨班数据（成绩 91、电话尾号 003）一个字都不能有
    expect(a).toContain('没有找到')
    expect(a).not.toContain('91')
    expect(a).not.toContain('13800000003')
    expect(a).not.toContain('数据结构')
  })

  it('直接问其他班级：不得把外班当本班答', async () => {
    await sendMessage('计算机2班有多少人', { typewriter: { charDelay: 0 } })
    const a = lastAnswer()
    expect(a).not.toContain('王芳')
    expect(a).not.toMatch(/2\s*人/) // 外班人数（2）不得当成答案
  })

  it('非班级数据（待办）不受作用域影响', async () => {
    await sendMessage('我有哪些待办', { typewriter: { charDelay: 0 } })
    const a = lastAnswer()
    // 待办是个人数据：3 项必须全部还在（聚合计数），证明作用域没有误滤非班级集合
    expect(a).toContain('共 3 项')
  })

  /* ── 缺陷批 2 补漏（2026-11-18）：AI 面板的非问答取数也要锁本班 ──────────
   * 问答链路已由 send.js 统一走作用域 store；面板自己的两处取数（主动建议、
   * 姓名链接索引）以前仍直读全量 store。下面两条用**真实的**
   * resolveClassScope（cadre 构建下才非 null）钉住这两处的读侧口径。 */
  it('AI 面板「今天值得关注」只用本班数据', () => {
    const store = globalThis.__routeStore
    const scope = resolveClassScope(store)
    expect(scope).not.toBeNull()
    expect(scope.boundClass).toBe('计算机1班')
    const items = buildProactiveSuggestions(scopedStoreForAi(store, scope))
    expect(items.length).toBeGreaterThan(0)
    const names = items.map((/** @type {any} */ x) => x.studentName).filter(Boolean)
    for (const n of names) expect(['张伟', '丁一']).toContain(n)
    expect(names).not.toContain('李四')
    expect(names).not.toContain('王芳')
  })

  it('AI 面板姓名索引只认本班名册（历史消息里的外班姓名不再可点）', () => {
    const store = globalThis.__routeStore
    const scoped = scopedStoreForAi(store, resolveClassScope(store))
    const index = buildNameIndexFromRosters(scoped.students, scoped.alumni)
    expect(index.names).toContain('张伟')
    expect(index.names).not.toContain('李四')
    expect(index.names).not.toContain('王芳')
  })
})
