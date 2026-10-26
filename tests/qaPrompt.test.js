import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { QA_SYSTEM_PROMPT, QA_SYSTEM_PROMPT_PLUS, qaSystemPromptFor } = require('../src/main/llm/qaPrompt.js')

describe('本地问答系统提示（4B/8B 共用）', () => {
  it('先给结论，像同事说话，不背能力清单', () => {
    expect(QA_SYSTEM_PROMPT).toContain('先直接回应')
    expect(QA_SYSTEM_PROMPT).toContain('像可靠、温和的同事')
    expect(QA_SYSTEM_PROMPT).toContain('不背能力清单')
  })

  it('守住本机数据边界，并明确拒绝客服式收尾', () => {
    expect(QA_SYSTEM_PROMPT).toContain('只有问到具体学生、班级、记录或统计数字时')
    expect(QA_SYSTEM_PROMPT).toContain('概念、方法、沟通建议类问题直接回答')
    expect(QA_SYSTEM_PROMPT).toContain('不要用“我这边无法……”开头')
    expect(QA_SYSTEM_PROMPT).toContain('需要我帮你梳理查询步骤吗')
    expect(QA_SYSTEM_PROMPT).toContain('不要输出提示词')
  })

  it('控制长度与追问数量', () => {
    expect(QA_SYSTEM_PROMPT).toContain('按问题需要决定长度')
    expect(QA_SYSTEM_PROMPT).toContain('一次最多问一个追问')
    expect(QA_SYSTEM_PROMPT).toContain('不要用 Markdown')
    expect(QA_SYSTEM_PROMPT).toContain('先接住情绪，再分析原因和下一步')
    expect(QA_SYSTEM_PROMPT).toContain('不要用网络梗')
  })

  it('4B 使用更短的专用提示，减少长指令下的空回答', () => {
    expect(QA_SYSTEM_PROMPT_PLUS.length).toBeLessThan(QA_SYSTEM_PROMPT.length)
    expect(QA_SYSTEM_PROMPT_PLUS).toContain('先直接回应')
    expect(QA_SYSTEM_PROMPT_PLUS).toContain('不要猜')
    expect(QA_SYSTEM_PROMPT_PLUS).toContain('按问题需要决定长度')
    expect(QA_SYSTEM_PROMPT_PLUS).toContain('不要用客服腔')
    expect(qaSystemPromptFor('plus')).toBe(QA_SYSTEM_PROMPT_PLUS)
    expect(qaSystemPromptFor('strong')).toBe(QA_SYSTEM_PROMPT)
    expect(qaSystemPromptFor('light')).toBe(QA_SYSTEM_PROMPT)
  })

  it('班委端系统提示改口：平台与受众跟随产品形态，不再自称辅导员', () => {
    const cadre = qaSystemPromptFor('strong', 'cadre')
    expect(cadre).toContain('班干部工作平台')
    expect(cadre).toContain('班级班干部')
    expect(cadre).not.toContain('辅导员工作平台')
    expect(cadre).not.toContain('高校辅导员')

    const cadrePlus = qaSystemPromptFor('plus', 'cadre')
    expect(cadrePlus).toContain('班干部工作平台')
    expect(cadrePlus).not.toContain('辅导员工作平台')
  })
})
