import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

describe('AI 写确认卡：对象 / 影响 / 风险 / 二次确认', () => {
  // 写提案确认卡的模板已抽到 AiMessageList：两边一起读，断言原样
  const panel = read('src/renderer/src/components/ai/AiChatPanel.vue') +
    read('src/renderer/src/components/ai/AiMessageList.vue')
  const conv = read('src/renderer/src/ai-core/conversation.js')

  it('确认卡显示目标对象、影响条数与风险提示', () => {
    expect(panel).toContain('write-card__meta')
    expect(panel).toContain('对象：')
    expect(panel).toContain('影响：')
    expect(panel).toContain('riskText')
    expect(panel).toContain('write-card__risk')
  })

  it('敏感操作在确认前再问一次', () => {
    expect(panel).toContain("p.riskLevel === 'sensitive'")
    expect(panel).toContain('ElMessageBox.confirm')
    expect(panel).toContain('确认敏感写入')
  })

  it('元信息随会话落盘，历史卡片读回后仍完整', () => {
    for (const key of ['targetLabel', 'impact', 'impactUnit', 'riskLevel', 'riskText']) {
      expect(conv).toContain(key)
    }
  })
})
