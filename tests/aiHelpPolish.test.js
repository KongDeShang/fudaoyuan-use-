import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { buildHelp, tierGapLines } from '../src/renderer/src/utils/ai/answerBuilders.js'

/**
 * 批次 4 · help 兜底精简 + 去强迫升级；2026-10-20 · 对话回答彻底移除升级/档位话术。
 *
 * 用户的原话：那一大段"这个问题我暂时还答不了 + 我能直接答 + 问具体些 + …"
 * 太机械；"去下载更大模型"像在逼人升级。2026-10-20 再进一步：**AI 回答里
 * 不再出现"升级模型/升级档位"的话语**。这里钉四件事：
 *   ① help 从 5 行压到 2 行，但三个锚（还答不了 / 你能问哪方面 / 我能直接答）一个不少；
 *   ② 档位话术不再拼进正文，改存 tierGapNote（落盘白名单里要有它）；
 *   ③ tierGapNote 的内容不再出现"档位 / 升级 / 换更强模型 / 模型与联网"；
 *   ④ 面板底部只剩淡字，不再有"换更强的本地模型 / 看档位对比"出口。
 */

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')

describe('buildHelp：5 行压到 2 行，锚点保留', () => {
  it('跑题兜底：2 行，保留"还答不了"与"我能直接答"', () => {
    const d = buildHelp()
    expect(d.lines.length).toBe(2)
    expect(d.lines.join('')).toContain('还答不了')
    expect(d.lines.join('')).toContain('我能直接答')
  })

  it('泛问兜底：2 行，保留"你是想问哪方面"', () => {
    const d = buildHelp(undefined, true)
    expect(d.lines.length).toBe(2)
    expect(d.lines.join('')).toContain('还答不了')
    expect(d.lines.join('')).toContain('你是想问哪方面')
  })
})

describe('档位话术：去承诺、去强迫、去"升级/档位"字样', () => {
  it('模型正常答不了 → 只如实说"没答上来"，不点名档位、模型或升级', () => {
    const all = tierGapLines({ tierId: 'flagship', tierLabel: '旗舰版', modelState: 'ready', modelTierId: 'plus' }).join('')
    expect(all).toContain('没答上来')
    expect(all).not.toContain('就答得了')
    expect(all).not.toContain('接不住')
    expect(all).not.toContain('档位')
    expect(all).not.toContain('升级')
    expect(all).not.toContain('模型与联网')
    expect(all).not.toContain('增强档')
    expect(all).not.toContain('强力档')
  })
})

describe('接线：话术移到气泡底部（源码级）', () => {
  const chat = read('../src/renderer/src/utils/ai/chatSession.js')
  const finalize = read('../src/renderer/src/ai/session/finalize.js')
  const conv = read('../src/renderer/src/ai-core/conversation.js')
  // tierGapNote 淡字随消息模板抽到 AiMessageList：两边一起读，断言原样
  const panel = read('../src/renderer/src/components/ai/AiChatPanel.vue') +
    read('../src/renderer/src/components/ai/AiMessageList.vue')

  it('正文不再拼接 gapLines，而是存进 tierGapNote', () => {
    expect(finalize).toContain('tierGapNote = gapLines.join')
    expect(chat).not.toContain('answer.text = `${answer.text}\\n${gapLines')
  })

  it('tierGapNote 进了落盘白名单与读回净化', () => {
    expect(conv).toContain("'tierGapNote'")
    expect(conv).toContain("tierGapNote: String(out.tierGapNote || '')")
  })

  it('面板底部只留淡字提示，不再有"换更强的本地模型/看档位对比"出口', () => {
    expect(panel).toMatch(/v-if="msg\.tierGapNote"/)
    expect(panel).toContain('msg.tierGapNote')
    // 先剥注释再查：注释里故意写了这些词（写清撤掉的是什么），直接查会把注释当成"又回来了"
    const code = panel.replace(/<!--[\s\S]*?-->/g, '')
    expect(code).not.toContain('换更强的本地模型')
    expect(code).not.toContain('看档位对比')
    expect(code).not.toContain('goDownloadModel')
    expect(code).not.toContain('showTierDoc')
  })
})
