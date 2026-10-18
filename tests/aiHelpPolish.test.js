import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { buildHelp, tierGapLines } from '../src/renderer/src/utils/ai/answerBuilders.js'

/**
 * 批次 4 · help 兜底精简 + 去强迫升级。
 *
 * 用户的原话：那一大段"这个问题我暂时还答不了 + 我能直接答 + 问具体些 + …"
 * 太机械；"去下载更大模型"像在逼人升级。这里钉四件事：
 *   ① help 从 5 行压到 2 行，但三个锚（还答不了 / 你能问哪方面 / 我能直接答）一个不少；
 *   ② 档位话术不再拼进正文，改存 tierGapNote（落盘白名单里要有它）；
 *   ③ 下载路径的措辞去承诺、去强迫（不再说"这类问题就答得了"）；
 *   ④ 面板底部的入口文案不再是"去下载更大的模型"。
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

describe('档位话术：去承诺、去强迫', () => {
  it('装小了那条不再说"这类问题就答得了"（那是承诺），也不再"接不住"', () => {
    const all = tierGapLines({ tierId: 'flagship', tierLabel: '旗舰版', modelState: 'ready', modelTierId: 'light' }).join('')
    expect(all).not.toContain('就答得了')
    expect(all).not.toContain('接不住')
    // 有用信息照旧保留：装的是什么、能下什么、去哪儿下
    expect(all).toContain('「轻量档」')
    expect(all).toContain('模型与联网')
    expect(all).toContain('「增强档」')
  })
})

describe('接线：话术移到气泡底部（源码级）', () => {
  const chat = read('../src/renderer/src/utils/ai/chatSession.js')
  const conv = read('../src/renderer/src/utils/ai/conversation.js')
  const panel = read('../src/renderer/src/components/ai/AiChatPanel.vue')

  it('正文不再拼接 gapLines，而是存进 tierGapNote', () => {
    expect(chat).toContain('tierGapNote = gapLines.join')
    expect(chat).not.toContain('answer.text = `${answer.text}\\n${gapLines')
  })

  it('tierGapNote 进了落盘白名单与读回净化', () => {
    expect(conv).toContain("'tierGapNote'")
    expect(conv).toContain("tierGapNote: String(out.tierGapNote || '')")
  })

  it('面板底部渲染淡字提示，不再用"去下载更大的模型"这种命令式文案', () => {
    expect(panel).toMatch(/v-if="msg\.tierGapNote"/)
    expect(panel).toContain('msg.tierGapNote')
    expect(panel).toContain('换更强的本地模型')
    expect(panel).not.toContain('去下载更大的模型')
  })
})
