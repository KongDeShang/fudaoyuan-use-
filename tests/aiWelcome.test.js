import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * 批次 8 · 开场个性化 + 记忆外显（源码级守卫）。
 *
 * 三件"它认不认识我"的小事：
 *   ① 欢迎语按时段问候 + 叫出姓名；
 *   ② 上次聊到哪，点一下接着那个会话；
 *   ③ 常问班级/学生外显，可接着问、也可清除。
 * 「试试」问法的时间/页面/数据推荐在批次二已经接好（quickAsksFor 的 ctx），
 * 这里一并钉住别再退回老行为。
 */

const root = dirname(fileURLToPath(import.meta.url))
const panel = readFileSync(join(root, '../src/renderer/src/components/ai/AiChatPanel.vue'), 'utf8')
const tpl = panel.slice(0, panel.lastIndexOf('</template>'))

describe('开场个性化', () => {
  it('欢迎语按时段问候 + 称呼姓名', () => {
    expect(panel).toContain('function greetingByHour')
    expect(panel).toContain('const welcomeGreeting = computed')
    expect(tpl).toContain('{{ welcomeGreeting }}')
    expect(panel).toContain('store.settings && store.settings.userName')
  })

  it('「上次聊到」可点，接着上次会话', () => {
    expect(panel).toContain('const lastSession = computed')
    expect(panel).toContain('function openLastSession')
    expect(tpl).toContain('v-if="lastSession"')
    expect(tpl).toContain('@click="openLastSession"')
    expect(panel).toContain('openSession(lastSession.value.id)')
  })

  it('「试试」问法仍按时间/页面/数据状态推荐（不退回老行为）', () => {
    expect(panel).toMatch(/quickAsksFor\([\s\S]*?smartRecommend\.ok\.value \? \{ store, now: new Date\(\) \} : \{\}/)
    expect(panel).toContain('welcomeExamples')
    expect(tpl).toContain('chat-welcome__examples')
    expect(tpl).toContain('welcomeExamples.length && !proactiveItems.length')
    expect(tpl).toContain('@click="ask(q.text)"')
  })
})

describe('常问记忆外显', () => {
  it('欢迎块显示「我记得你常关注」，可接着问', () => {
    expect(panel).toContain('const memoryHint = computed')
    expect(panel).toContain('function useMemoryHint')
    expect(tpl).toContain('v-if="memoryHint"')
    expect(tpl).toContain('我记得你常关注')
    expect(tpl).toContain('@click="useMemoryHint"')
  })

  it('「不用记了」真的清除并落盘', () => {
    expect(panel).toContain('function clearMemoryHint')
    expect(panel).toContain('forget(readMemory(store.settings)')
    expect(panel).toContain("store.markDirty('settings')")
    expect(tpl).toContain('@click="clearMemoryHint"')
  })
})
