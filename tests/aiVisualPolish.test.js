import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  applyExpressionPolicy,
  getExpressionDensity,
  maxEmojiFor,
  setExpressionDensity,
  EXPRESSION_WHITELIST
} from '../src/renderer/src/utils/ai/expressionDensity.js'
import { guardStyle } from '../src/renderer/src/utils/ai/styleGuard.js'

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')

describe('B6 用户气泡、磨砂与表达密度', () => {
  const memory = new Map()
  beforeEach(() => {
    memory.clear()
    globalThis.localStorage = {
      getItem: key => memory.has(key) ? memory.get(key) : null,
      setItem: (key, value) => memory.set(key, String(value))
    }
    setExpressionDensity('light')
  })
  afterEach(() => { delete globalThis.localStorage })

  it('用户气泡走低饱和语义 token，深浅色各一套', () => {
    const tokens = read('../src/renderer/src/styles/tokens.css')
    for (const name of ['--chat-user-bg', '--chat-user-line', '--chat-user-text', '--chat-user-glass-bg']) {
      expect(tokens).toContain(name)
      expect(tokens.split(name).length - 1).toBeGreaterThanOrEqual(2)
    }
    const panel = read('../src/renderer/src/components/ai/AiChatPanel.vue')
    expect(panel).toContain('background: var(--chat-user-bg)')
    expect(panel).toContain('background: var(--chat-user-glass-bg)')
    expect(panel).not.toMatch(/chat-msg--user \.chat-msg__text \{[^}]*background:\s*var\(--accent\)/)
  })

  it('用户气泡保留磨砂；助手回答不再套磨砂卡片', () => {
    const tokens = read('../src/renderer/src/styles/tokens.css')
    expect(tokens).toContain('--chat-glass-bg')
    expect(tokens).toContain('--chat-glass-blur')
    expect(tokens).toContain('--chat-glass-highlight')
    const panel = read('../src/renderer/src/components/ai/AiChatPanel.vue')
    expect(panel).toContain('backdrop-filter: var(--chat-glass-blur)')
    expect(panel).toContain('-webkit-backdrop-filter: var(--chat-glass-blur)')
    expect(panel).toContain('@supports not ((backdrop-filter: blur(1px))')
    // 2026-10-22：助手气泡改为透明，只有用户气泡还用磨砂。
    expect((panel.match(/backdrop-filter: var\(--chat-glass-blur\)/g) || []).length)
      .toBeGreaterThanOrEqual(2)
    expect(panel).not.toMatch(/\.ans-card[^}]*backdrop-filter/)
  })

  it('回答首行不加粗；失败不再输出“下一步”', () => {
    const panel = read('../src/renderer/src/components/ai/AiChatPanel.vue')
    expect(panel).toContain('.ans-lead {\n  font-size: 14px; font-weight: 400;')
    expect(panel).not.toContain('下一步：')
    expect(panel).not.toContain('没太听懂这句')
    const reason = read('../src/renderer/src/ai-core/failureReason.ts')
    expect(reason).not.toContain('没太听懂这句')
    expect(reason).not.toContain('换个问法')
  })

  it('设置保存后标注立即生效，并给 5 秒撤销', () => {
    const settings = read('../src/renderer/src/components/settings/SettingsAiPane.vue')
    expect(settings).toContain('保存后立即生效')
    expect(settings).toContain('applyUndo')
    expect(settings).toContain('5000')
  })

  it('会话支持重命名，且只有一个状态源', () => {
    const menu = read('../src/renderer/src/components/ai/AiSessionMenu.vue')
    const persistence = read('../src/renderer/src/ai/session/persistence.js')
    expect(menu).toContain('onRename')
    expect(menu).toContain('重命名会话')
    expect(persistence).toContain('export function renameSession')
  })

  it('表达密度默认轻量，可关闭并持久化', () => {
    expect(getExpressionDensity()).toBe('light')
    expect(setExpressionDensity('off')).toBe('off')
    expect(getExpressionDensity()).toBe('off')
    expect(setExpressionDensity('medium')).toBe('medium')
    expect(getExpressionDensity()).toBe('medium')
  })

  it('数据/失败/安全/写操作表情为零，聊天最多一个', () => {
    expect(maxEmojiFor({ density: 'medium', speechAct: 'data' })).toBe(0)
    expect(maxEmojiFor({ density: 'medium', speechAct: 'repair' })).toBe(0)
    expect(maxEmojiFor({ density: 'medium', speechAct: 'boundary' })).toBe(0)
    expect(maxEmojiFor({ density: 'medium', speechAct: 'action' })).toBe(0)
    expect(maxEmojiFor({ density: 'light', speechAct: 'chat' })).toBe(1)
    expect(maxEmojiFor({ density: 'off', speechAct: 'chat' })).toBe(0)
    expect(applyExpressionPolicy('先歇口气 🌙 👀', { density: 'light', speechAct: 'chat' })).toBe('先歇口气 🌙')
    expect(applyExpressionPolicy('先歇口气 😀 🌙', { density: 'light', speechAct: 'chat' })).toBe('先歇口气 🌙')
    expect(applyExpressionPolicy('先歇口气 🌙', { density: 'off', speechAct: 'chat' })).toBe('先歇口气')
  })

  it('白名单固定，复制与报告出口会去掉氛围表情', () => {
    expect(EXPRESSION_WHITELIST.length).toBeGreaterThanOrEqual(8)
    expect(EXPRESSION_WHITELIST.length).toBeLessThanOrEqual(12)
    const actions = read('../src/renderer/src/ai/session/answerActions.js')
    const report = read('../src/renderer/src/ai-core/htmlReport.js')
    expect(actions).toContain("applyExpressionPolicy(msg.authority || '', { density: 'off' })")
    expect(report).toContain("applyExpressionPolicy(o.authority || '', { density: 'off' })")
    expect(guardStyle('先歇口气 🌙', { maxEmoji: 0 }).text).toBe('先歇口气')
    expect(guardStyle('先歇口气 😀 🌙', { maxEmoji: 1 }).text).toBe('先歇口气 🌙')
  })

  it('设置页提供关闭 / 轻量 / 适中三档', () => {
    const settings = read('../src/renderer/src/components/settings/SettingsAiPane.vue')
    expect(settings).toContain('AI 表达密度')
    expect(settings).toContain('value="off"')
    expect(settings).toContain('value="light"')
    expect(settings).toContain('value="medium"')
    expect(settings).toContain('功能图标始终保留')
  })
})
