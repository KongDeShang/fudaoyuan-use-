import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * 批次 5 · 消息工具收敛（源码级守卫）。
 *
 * 用户口径：默认气泡下要干净 ——
 *   · 「转成待办」直接删除；
 *   · 复制/报告/回滚不再常驻一排，只留复制，其余收进「⋯」；
 *   · 「有用 / 答得不对」默认不露出来，hover 或键盘聚焦才出现。
 */

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')

describe('消息工具收敛', () => {
  const panel = read('../src/renderer/src/components/ai/AiChatPanel.vue')
  const chat = read('../src/renderer/src/utils/ai/chatSession.js')

  it('「转成待办」从界面与 chatSession 彻底移除', () => {
    expect(panel).not.toContain('@click="toTask(msg)"')
    expect(panel).not.toMatch(/toTask,/)
    expect(chat).not.toMatch(/export function toTask/)
    expect(chat).not.toContain('normalizeTask')
  })

  it('报告 / 回滚收进「⋯」下拉，默认只留复制', () => {
    expect(panel).toContain('aria-label="更多操作"')
    expect(panel).toContain('onToolCommand(cmd, msg)')
    expect(panel).toContain('command="report"')
    expect(panel).toContain('command="rollback"')
    // 旧的两个常驻按钮不再直接挂在模板上
    expect(panel).not.toContain('@click="openReport(msg)"')
    expect(panel).not.toContain('@click="rollback(msg)"')
  })

  it('反馈默认隐藏，hover / 键盘聚焦才出现', () => {
    expect(panel).toContain("'ans-feedback--idle': !msg.feedback")
    expect(panel).toContain('.chat-msg:hover .ans-feedback--idle')
    expect(panel).toContain('.chat-msg:focus-within .ans-feedback--idle')
  })
})
