import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { retrieveRelevant } from '../src/renderer/src/utils/ai/rag.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 批次 9 · RAG 依据外显。
 *
 * 「本机数据问答」这句话要有据可查：检索到哪几组、各几条，气泡底部用一行淡字
 * 说出来，点开能看分组。这里钉两件事：检索真的给出分组；这条依据一路带到
 * 消息与落盘白名单里。
 */

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')

describe('RAG 检索分组', () => {
  it('点名学生时按记录类型分组返回（label + rows）', () => {
    const r = retrieveRelevant('张伟最近有什么记录', makeStore())
    expect(r).toBeTruthy()
    expect(r.groups.length).toBeGreaterThan(0)
    for (const g of r.groups) {
      expect(typeof g.label).toBe('string')
      expect(Array.isArray(g.rows)).toBe(true)
      expect(g.rows.length).toBeGreaterThan(0)
    }
  })
})

describe('依据接线（源码级）', () => {
  const rag = read('../src/renderer/src/utils/ai/rag.js')
  const message = read('../src/renderer/src/ai/session/message.js')
  const conv = read('../src/renderer/src/ai-core/conversation.js')
  // 证据展开的模板已抽到 AiMessageList，ans-evidence 块又抽到 AiEvidencePanel：
  // 三个文件一起读，断言原样
  const panel = read('../src/renderer/src/components/ai/AiChatPanel.vue') +
    read('../src/renderer/src/components/ai/AiMessageList.vue') +
    read('../src/renderer/src/components/ai/AiEvidencePanel.vue')

  it('rag.js 把 groups 收成 sources 并随答案返回', () => {
    expect(rag).toContain('const sources = (retrieved.groups')
    expect(rag).toMatch(/sources,\s*\n\s*\/\/ 回答被输出上限掐断/)
  })

  it('消息带 sources，且落盘白名单/读回净化都有它', () => {
    expect(message).toContain('sources: Array.isArray(answer.sources)')
    expect(conv).toContain("'sources'")
    expect(conv).toContain('sanitizeSources(out.sources)')
    expect(conv).toContain('sanitizeSources(m.sources)')
  })

  it('回答上方的小三角展开依据分组，默认不占正文', () => {
    expect(panel).toContain('v-if="hasEvidence(msg)"')
    expect(panel).toContain('class="ans-disclosure"')
    expect(panel).toContain('v-if="hasEvidence(msg) && isEvidenceOpen(msg)"')
    expect(panel).toContain('@click="toggleEvidence(msg)"')
    expect(panel).toContain('class="ans-evidence"')
  })

  it('每条依据带最多 3 条记录摘要（不是只有条数）', () => {
    expect(rag).toContain('items: rows.slice(0, 3).map(rowToLine)')
    // strict 整改会给表达式包一层 @type 断言；断言的是"原样透传"这件事，不是逐字排版
    expect(conv).toMatch(/items: \(.*Array\.isArray\(s\.items\) \? s\.items : \[\]/)
    expect(panel).toContain('s.items')
    expect(panel).toContain('ans-sources__snippets')
  })
})
