import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 「权威结论 · 本机数据算出」从**每条**回答头上搬到了**整页一句**
 * （2026-10-08 · 用户口径："不用每次回消息都强调"）。
 *
 * 这件事是"这个助手整体的性质"，不是单条答案的信息 —— 问十轮读十遍纯属噪音。
 * 但改造有两类错，都不会报错、只会"看起来怪"或"少了一句该有的说明"：
 *   ① 删过头：三类回答下面的**徽标**（模型规划 / 模型查询 / 被档案纠正过）
 *      跟着一起没了 —— 那几枚说的是"**这一条**为什么特殊"，必须留着；
 *   ② 加了却又没删干净：顶部细条加上了，每条头上那句还印着 —— 于是同一句话
 *      一天里出现 N+1 次，比改之前更啰嗦。
 * 所以这里按**位置**钉：那一次出现在细条里、且排在消息列表之前。
 *
 * ⚠️ 导出物不算"重复强调"：报告页（htmlReport）与复制到剪贴板的 Markdown
 * 里**照旧**带这句话 —— 那是一次交付出去的成品，脱离应用就没有上下文了。
 * 最后一条反向守卫专门防"顺手把这句也删了"。
 */

const PANEL = '../src/renderer/src/components/ai/AiChatPanel.vue'
const LIST = '../src/renderer/src/components/ai/AiMessageList.vue'
const WELCOME = '../src/renderer/src/components/ai/AiChatWelcome.vue'
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8')
const PANEL_SRC = read(PANEL)
const LIST_SRC = read(LIST)
const WELCOME_SRC = read(WELCOME)

/**
 * 模板部分（去掉 HTML 注释）：数"界面上画出来的字"，注释里提多少次都不算。
 *
 * ⚠️ 取**最外层**那个块：文件里还有 `<template v-for>` / `<template #reference>`
 * 这类内嵌块，用非贪婪的 `(<template>…?</template>)` 会停在**第一个**内嵌块上
 * （第 100 行左右就有一个），于是后面三百行全被切掉 —— 断言会以"找不到"的形式失败，
 * 看着像代码没写，其实是测试自己截错了地方。
 */
function templateOf (src) {
  const open = src.indexOf('<template>')
  const close = src.lastIndexOf('</template>')
  expect(open, '这个文件没有 <template> 块？').toBeGreaterThan(-1)
  expect(close).toBeGreaterThan(open)
  return src.slice(open + '<template>'.length, close).replace(/<!--[\s\S]*?-->/g, '')
}
const TPL = templateOf(PANEL_SRC)
const LIST_TPL = templateOf(LIST_SRC)

describe('页面级说明已删除，只留必要工具', () => {
  it('不再显示“回答都由本机数据算出”整页说明', () => {
    expect(TPL).not.toContain('本机数据算出')
    expect(TPL).not.toContain('默认不联网、不上传')
    // 消息气泡已抽到 AiMessageList：同样的两条不得出现在那里
    expect(LIST_TPL).not.toContain('本机数据算出')
    expect(LIST_TPL).not.toContain('默认不联网、不上传')
    expect(PANEL_SRC).not.toContain('chat-authority-note')
  })

  it('对话搜索仍然保留，且只保留一个搜索入口', () => {
    expect(TPL).toContain('class="chat-toolbar"')
    expect((TPL.match(/chat-search-toggle/g) || []).length).toBe(1)
  })
})

describe('每条回答头上的徽标：一个都没少', () => {
  it('「权威结论 · 本机数据算出」这行字与那个锁已经不在消息块里了', () => {
    expect(TPL).not.toContain('权威结论 · 本机数据算出')
  })

  it('气泡元信息行**只在有话说时才画**（工程字眼撤掉之后又回到这条规矩）', () => {
    // 演进：最早"没徽标就不画" → 阶段 2 加了四态来源徽标、于是无条件常驻 →
    // 现在"像人一样说话"专项把来源徽标**整批撤掉**，这一行自然又回到条件渲染：
    // 唯一可能冒出来的是"已按档案纠正 N 处"（那条说的是用户的数据被改过，必须说）。
    // 消息气泡已抽到 AiMessageList：这几行都在那个组件里
    expect(LIST_SRC).toContain('class="ans-bubble__meta"')
    expect(LIST_SRC).toContain('v-if="msg.corrected"')
    expect(LIST_SRC).toContain('v-else-if="msg.isEmpty"')
    expect(LIST_SRC).toContain('v-else-if="msg.isHelp && msg.tierGap"')
  })

  it('来源徽标已**整批撤掉**（本机规则引擎 / 模型查询 / 模型规划 / 本地模型思考 一个字都不该回来）', () => {
    // 它们是工程语言，摆在回答头上会把"跟你说话"变成"跟你交代流程"。
    // 想知道这段怎么来的 → 看思考过程面板。
    // 先去注释再查：这条注释**故意**列了这些词（写清撤的是什么），
    // 直接查源码会把注释里那几个词当成"又回来了"。
    // 消息区已抽到 AiMessageList：两个文件一起查，守卫不回退
    const codeOnly = (PANEL_SRC + LIST_SRC).replace(/<!--[\s\S]*?-->/g, '').replace(/^[ \t]*\/\/.*$/gm, '')
    for (const word of ['本机规则引擎', '模型查询 · 算法核验', '模型规划 · 算法核验', '本地模型思考', '算法核验']) {
      expect(codeOnly, '又出现了工程字眼：' + word).not.toContain(word)
    }
    expect((codeOnly.match(/ans-badge--rule|ans-badge--agent|ans-badge--plan|ans-badge--query/g) || []).length).toBe(0)
  })
})

describe('答不上来时：只有淡字，没有档位/升级出口', () => {
  it('淡字挂的是 msg.tierGapNote —— **不是** msg.isHelp（那个 id 被三种 help 共用）', () => {
    const marker = 'v-if="msg.tierGapNote"'
    expect(LIST_TPL).toContain(marker)
    // 2026-10-20 起不再渲染"换更强的本地模型 / 看档位对比"出口。
    // 先剥注释再查：注释里故意写了这些词（写清撤掉的是什么）。
    const code = LIST_TPL.replace(/<!--[\s\S]*?-->/g, '')
    expect(code).not.toContain('看档位对比')
    expect(code).not.toContain('goDownloadModel')
    expect(code).not.toContain('showTierDoc')
  })

  it('showTierDoc 出口已随"对话不出现升级/档位话术"移除（不再打开推广页）', () => {
    const code = PANEL_SRC.replace(/<!--[\s\S]*?-->/g, '').replace(/^[ \t]*\/\/.*$/gm, '')
    expect(code).not.toContain('async function showTierDoc')
    expect(code).not.toContain('LANDING_URL')
    expect(code).not.toContain('window.open(LANDING_URL')
  })

  it('档位从界面这一层传下去（chatSession 不碰 store：那边没有 setActivePinia）', () => {
    expect(PANEL_SRC).toContain('tierId: tier.effectiveTier')
    expect(PANEL_SRC).toContain('tierLabel: tier.tierLabel')
    expect(read('../src/renderer/src/utils/ai/chatSession.js')).not.toContain('useTierStore')
  })

  it('noModel 的欢迎提示只留下载入口，不再强迫升级', () => {
    // 欢迎块连同这条提示已抽到 AiChatWelcome（面板里只剩对它的引用）
    const start = WELCOME_SRC.indexOf('chat-welcome__notice')
    const block = WELCOME_SRC.slice(start, WELCOME_SRC.indexOf('</div>', start))
    // 模型与联网已经迁到独立的「AI 与模型」设置分区。
    expect(block).toContain("query: { tab: 'ai', section: 'sec-models' }")
    expect(block).toContain('下载本地模型')
    expect(block).not.toContain('升级档位')
    expect(block).not.toContain('showTierDoc')
  })

  it('不写「挡位」（错别字不该进用户可见文案）', () => {
    expect(TPL.includes('挡位') || LIST_TPL.includes('挡位'), '模板里出现了「挡位」').toBe(false)
  })
})

describe('导出物照旧带这句（那是交付出去的成品，脱离应用就没有上下文）', () => {
  it('报告页的徽标还在', () => {
    expect(read('../src/renderer/src/ai-core/htmlReport.js')).toContain('权威结论 · 本机数据算出')
  })

  it('复制结论的 Markdown 标题还在', () => {
    expect(read('../src/renderer/src/ai/session/persistence.js')).toContain('### 权威结论（本机数据算出）')
  })
})
