import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * 批次 5 · 消息工具收敛（源码级守卫）。
 *
 * 用户口径：默认气泡下要干净 ——
 *   · 「转成待办」直接删除；
 *   · 完整报告入口删除，回滚收进「⋯」；
 *   · 「有用 / 答得不对」不再显示；
 *   · 复制只留气泡右下角一枚小图标。
 */

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')

describe('消息工具收敛', () => {
  // 消息区模板已抽到 AiMessageList：两边一起读，断言原样
  const panelSrc = read('../src/renderer/src/components/ai/AiChatPanel.vue')
  const listSrc = read('../src/renderer/src/components/ai/AiMessageList.vue')
  const panel = panelSrc + listSrc
  const tpl = panelSrc.slice(0, panelSrc.lastIndexOf('</template>')) +
    listSrc.slice(0, listSrc.lastIndexOf('</template>'))
  const chat = read('../src/renderer/src/utils/ai/chatSession.js')

  it('「转成待办」从界面与 chatSession 彻底移除', () => {
    expect(panel).not.toContain('@click="toTask(msg)"')
    expect(panel).not.toMatch(/toTask,/)
    expect(chat).not.toMatch(/export function toTask/)
    expect(chat).not.toContain('normalizeTask')
  })

  it('回滚收进「更多」下拉，复制改为气泡右下角图标', () => {
    expect(panel).toContain('aria-label="更多回答操作"')
    expect(panel).toContain('onToolCommand(cmd, msg)')
    expect(panel).toContain('command="rollback"')
    expect(panel).toContain('class="ans-actions__btn"')
    expect(panel).toContain('aria-label="复制"')
    expect(tpl).not.toContain('复制结论')
    expect(tpl).not.toContain('查看完整报告')
    // 旧的两个常驻按钮不再直接挂在模板上
    expect(panel).not.toContain('@click="openReport(msg)"')
    expect(panel).not.toContain('@click="rollback(msg)"')
  })

  it('「这条回答 / 有用 / 答得不对」不再出现在界面里', () => {
    expect(tpl).not.toContain('ans-feedback')
    expect(tpl).not.toContain('>有用<')
    expect(tpl).not.toContain('>答得不对<')
  })
})
