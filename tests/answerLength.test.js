import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ANSWER_LENGTH_KEY,
  DEFAULT_ANSWER_LENGTH,
  normalizeAnswerLength,
  getAnswerLength,
  setAnswerLength,
  answerLengthInstruction
} from '../src/renderer/src/utils/ai/answerLength.js'
import { buildCasualPrompt } from '../src/renderer/src/utils/ai/chatSession.js'

const root = dirname(fileURLToPath(import.meta.url))
const storage = new Map()

beforeEach(() => {
  storage.clear()
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value))
  }
})

afterEach(() => {
  delete globalThis.localStorage
})

describe('AI 回答长度偏好', () => {
  it('默认标准，非法值回落到标准', () => {
    expect(DEFAULT_ANSWER_LENGTH).toBe('standard')
    expect(normalizeAnswerLength('')).toBe('standard')
    expect(normalizeAnswerLength('whatever')).toBe('standard')
    expect(normalizeAnswerLength('short')).toBe('short')
  })

  it('偏好能读写，并且三种提示都不规定固定段落结构', () => {
    expect(getAnswerLength()).toBe('standard')
    expect(setAnswerLength('short')).toBe('short')
    expect(storage.get(ANSWER_LENGTH_KEY)).toBe('short')
    expect(getAnswerLength()).toBe('short')

    for (const value of ['short', 'standard', 'detailed']) {
      const text = answerLengthInstruction(value)
      expect(text).not.toContain('结论 + ')
      expect(text).not.toContain('三条依据')
      expect(text).not.toContain('必须按')
    }
  })

  it('自由对话 prompt 会按偏好改变长度提示', () => {
    const short = buildCasualPrompt('学生总迟到怎么管', [], { answerLength: 'short' })
    const standard = buildCasualPrompt('学生总迟到怎么管', [], { answerLength: 'standard' })
    const detailed = buildCasualPrompt('学生总迟到怎么管', [], { answerLength: 'detailed' })
    expect(short).toContain('能一两句说清')
    expect(standard).toContain('按问题需要决定长度')
    expect(detailed).toContain('可以多给一点依据')
    expect(short).not.toContain('三到五句')
    expect(detailed).not.toContain('三到五句')
  })

  it('设置页有清晰的长度入口', () => {
    const src = readFileSync(join(root, '../src/renderer/src/components/settings/SettingsAiPane.vue'), 'utf8')
    expect(src).toContain('AI 回答长度')
    expect(src).toContain('简短')
    expect(src).toContain('标准')
    expect(src).toContain('详细')
  })

  it('对话输入区也能切换回答长度', () => {
    const src = readFileSync(join(root, '../src/renderer/src/components/ai/AiChatPanel.vue'), 'utf8')
    expect(src).toContain('cycleAnswerLength')
    expect(src).toContain('answerLengthLabel')
    expect(src).toContain('回答长度')
    expect(src).toContain('快答')
    expect(src).toContain('细看')
  })
})
