import { describe, it, expect } from 'vitest'
import { makeStore, emptyStore } from './fixtures/aiStore'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer'
import { saveWriteDraft, listWriteDrafts, deleteWriteDraft, clearWriteDrafts, MAX_DRAFTS } from '../src/renderer/src/utils/ai/writeDrafts'
import { buildDrafts } from '../src/renderer/src/utils/ai/draftsPanel'

const draftsStore = () => makeStore({ drafts: [] })

describe('writeDrafts：存 / 取 / 删 / 上限', () => {
  it('存草稿：最新在前，记录工具与参数', () => {
    const store = draftsStore()
    const d = saveWriteDraft(store, { tool: 'createTalk', params: { studentName: '张伟', content: '谈了学业' } }, '用户取消')
    expect(d).toBeTruthy()
    expect(store.drafts.length).toBe(1)
    expect(store.drafts[0].tool).toBe('createTalk')
    expect(store.drafts[0].params.content).toBe('谈了学业')
    expect(store.drafts[0].reason).toBe('用户取消')
    // 无 plan / 无 store.drafts 时不炸
    expect(saveWriteDraft(store, null)).toBeNull()
    expect(saveWriteDraft(emptyStore(), { tool: 'x', params: {} })).toBeNull()
  })

  it('上限 50 条，超出裁掉最旧的', () => {
    const store = draftsStore()
    for (let i = 0; i < MAX_DRAFTS + 5; i++) {
      saveWriteDraft(store, { tool: 'createTask', params: { title: `t${i}` } })
    }
    expect(store.drafts.length).toBe(MAX_DRAFTS)
    expect(store.drafts[0].params.title).toBe(`t${MAX_DRAFTS + 4}`)
  })

  it('删除与清空', () => {
    const store = draftsStore()
    const a = saveWriteDraft(store, { tool: 'createTalk', params: {} })
    const b = saveWriteDraft(store, { tool: 'createTask', params: {} })
    expect(deleteWriteDraft(store, a.id).ok).toBe(true)
    expect(listWriteDrafts(store).length).toBe(1)
    expect(deleteWriteDraft(store, 'nonexistent').ok).toBe(false)
    expect(clearWriteDrafts(store)).toBe(1)
    expect(listWriteDrafts(store).length).toBe(0)
  })
})

describe('buildDrafts：草稿清单', () => {
  it('空 → 如实说明', () => {
    const d = buildDrafts(draftsStore())
    expect(d.lines.join('\n')).toContain('还没有写入草稿')
  })

  it('列出工具标题、摘要与缺的字段', () => {
    const store = draftsStore()
    saveWriteDraft(store, { tool: 'createTalk', params: { studentName: '张伟' } }, '缺内容')
    const d = buildDrafts(store)
    const lines = d.lines.join('\n')
    expect(lines).toContain('新建谈话记录')
    expect(lines).toContain('还差 内容')
  })

  it('字段已齐的草稿注明可直接确认', () => {
    const store = draftsStore()
    saveWriteDraft(store, { tool: 'createTask', params: { title: '交总结' } }, '')
    const d = buildDrafts(store)
    expect(d.lines.join('\n')).toContain('字段已齐，可直接确认')
  })
})

describe('answerQuestion 端到端', () => {
  it('「我的草稿」命中', () => {
    const store = draftsStore()
    saveWriteDraft(store, { tool: 'createTalk', params: { studentName: '张伟' } }, '缺内容')
    const a = answerQuestion('我的草稿', store)
    expect(a.plain).toContain('写入草稿 · 本机数据算出')
    expect(a.plain).toContain('新建谈话记录')
  })

  it('「还有草稿吗」也命中', () => {
    const a = answerQuestion('还有草稿吗', draftsStore())
    expect(a.plain).toContain('还没有写入草稿')
  })
})
