import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { displayText } from '../src/renderer/src/utils/ai/answerLayout.js'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { toStoredMessages, loadMessages } from '../src/renderer/src/utils/ai/conversation.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 批次八 · 8B 的**界面与落盘**这一半（纯函数那一半在 answerLayout.test.js）。
 *
 * 这一批把同一段内容从"印两遍"改成"正文分档 + 卡片兜底"，于是有三类错，
 * 都是**不报错、只看起来怪**的：
 *   ① 界面读错了字段：排版算好了却去画 `msg.authority`（全文）—— 重复行原样回来，
 *      改了等于没改；或者反过来，复制的结论变成被裁剪过的那一份（导出物少内容）；
 *   ② 卡片上少画一样（名次/样本量/度量名）而正文那一行照样被抑制 ——
 *      屏幕上少一个名次，看起来和"本来就四条"一模一样（answerLayout 那边从
 *      纯函数一侧钉了这条，这里钉**界面真的把这几样画出来了**）；
 *   ③ 打字机打到一半关窗，半句话落盘成了"这条历史回答只有一行"。
 *
 * 所以下面三块分别钉：模板/样式的形状、`shown` 的派生、以及面板不许 `v-html`。
 */

const PANEL = '../src/renderer/src/components/ai/AiChatPanel.vue'
const LIST = '../src/renderer/src/components/ai/AiMessageList.vue'
const EVIDENCE = '../src/renderer/src/components/ai/AiEvidencePanel.vue'
const CHART = '../src/renderer/src/components/ai/AiAnswerChart.vue'
const SESSION = '../src/renderer/src/utils/ai/chatSession.js'
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
// 消息气泡的模板与样式已抽到 AiMessageList，证据面板又抽到 AiEvidencePanel：
// 三份一起读，断言原样
const PANEL_SRC = read(PANEL) + read(LIST) + read(EVIDENCE)
const SESSION_SRC = read(SESSION)
const MSG_SRC = read('../src/renderer/src/ai/session/message.js')
const FINALIZE_SRC = read('../src/renderer/src/ai/session/finalize.js')
const SEND_SRC = read('../src/renderer/src/ai/session/send.js')

const NOW = new Date('2026-10-15T10:00:00')

/** 从样式里取一条规则块（`.x { … }`）。找不到就返回空串，让断言自己红 */
function rule (src, selector) {
  const m = new RegExp(`${selector.replace('.', '\\.')}\\s*\\{[^}]*\\}`).exec(src)
  return m ? m[0] : ''
}

/** 模板部分（去掉 HTML 注释）：数"界面上画出来的字"，注释里提多少次都不算 */
function templateOf (src) {
  const open = src.indexOf('<template>')
  const close = src.lastIndexOf('</template>')
  expect(open, '这个文件没有 <template> 块？').toBeGreaterThan(-1)
  expect(close).toBeGreaterThan(open)
  return src.slice(open + '<template>'.length, close).replace(/<!--[\s\S]*?-->/g, '')
}
const TPL = templateOf(PANEL_SRC)

describe('① 面板：正文逐行分档，读的是 shown', () => {
  it('挂载判据是 `msg.shown` —— 不是 `msg.authority`（后者是全文，画它等于没改）', () => {
    expect(TPL).toContain('v-if="msg.shown"')
    expect(TPL, '权威块又按全文渲染了').not.toContain('v-if="msg.authority"')
  })

  it('逐行渲染：第 0 行是提要，其余是明细（一行一个 div，不再是 pre-wrap 大块）', () => {
    expect(TPL).toContain('v-for="(line, li) in shownLines(msg)"')
    expect(TPL).toContain(":class=\"li === 0 ? 'ans-lead' : 'ans-line'\"")
  })

  it('数字强调只加在权威结论里；不再单独渲染模型改写块', () => {
    expect((PANEL_SRC.match(/<em v-else-if="seg\.num" class="ans-num">/g) || []).length).toBe(1)
    expect(PANEL_SRC).not.toContain('换一种说法')
    expect(PANEL_SRC).not.toContain('ans-block--narration')
  })

  it('⚠️ 面板不许出现 v-html（结论里带的是学生姓名与备注，拼 HTML 就是注入口）',
    () => {
      // 判据带 `=`：注释里**必须**能写"用分段渲染而不是 v-html"这句话来解释取舍，
      // 所以要禁的是绑定本身（`v-html=`），不是这三个字
      expect(PANEL_SRC).not.toMatch(/v-html\s*=/)
    })

  it('三档字号真的落在样式里（提要最重、明细次之、数字强调）', () => {
    const lead = rule(PANEL_SRC, '.ans-lead')
    expect(lead).toContain('font-size: 14px')
    expect(lead).toContain('font-weight: 400')
    expect(lead).toContain('color: var(--text-1)')

    const line = rule(PANEL_SRC, '.ans-line')
    expect(line).toContain('color: var(--text-2)')

    const num = rule(PANEL_SRC, '.ans-num')
    expect(num, '<em> 的默认斜体必须按掉，否则好端端一句话会歪着').toContain('font-style: normal')
    expect(num).toContain('font-weight: 700')
    expect(num).toContain('color: var(--accent-ink)')
    expect(num).toContain('font-variant-numeric: tabular-nums')
  })

  it('紧凑模式（右下角抽屉）首行与正文都用 14px 常规字重', () => {
    expect(rule(PANEL_SRC, '.ai-panel--compact .ans-lead')).toContain('font-size: 14px')
    expect(rule(PANEL_SRC, '.ai-panel--compact .ans-lead')).toContain('font-weight: 400')
    expect(rule(PANEL_SRC, '.ai-panel--compact .ans-line')).toContain('font-size: 14px')
  })

  it('分组小标题（「明细」）与相关页面的 hover 图标真的挂上了', () => {
    // 第 6 期起判的是**打码后**的卡片（displayCards），因为演示模式要连卡片一起遮
    expect(TPL).toContain('<div v-if="hasDetail(displayCards(msg))" class="ans-sec">明细</div>')
    // 相关页面收进右下角“更多回答操作”，不再是气泡外的独立一排
    expect(TPL).toContain('aria-label="更多回答操作"')
    expect(TPL).toContain('v-for="r in panelRefs(msg)"')
  })
})

describe('② 卡片：抑制正文那一行的依据，界面真的画出来了', () => {
  it('名次 / 样本量 / 度量名三样都在模板里（少画一样，正文就少一行信息）', () => {
    const chart = read(CHART)
    expect(chart).toContain('hasRank')
    expect(chart).toContain('row.rank')
    expect(chart).toContain('row.meta')
    expect(TPL).toContain('class="ans-card__metric"')
    // 名次与样本量随数据表保留；度量名按卡片
    expect(chart).toMatch(/v-if="hasRank"/)
    expect(chart).toMatch(/v-if="row\.meta"/)
    expect(TPL).toMatch(/v-if="c\.metric"/)
  })

  it('卡片标题可以被藏，度量名**不跟着藏**（藏了就是让界面对不上自己的话）', () => {
    const head = TPL.slice(TPL.indexOf('ans-card__head'), TPL.indexOf('<AiAnswerChart'))
    expect(head).toMatch(/v-if="showCardTitle\(msg\)"/)
    const metric = /<span v-if="c\.metric"/.exec(head)
    expect(metric, '度量名没了？').toBeTruthy()
    // 两个 v-if 是**并列**的兄弟节点：度量名不在 showCardTitle 那个 div 里面
    const titleDiv = /<div v-if="showCardTitle\(msg\)"[\s\S]*?<\/div>/.exec(head)
    expect(titleDiv).toBeTruthy()
    expect(titleDiv[0]).not.toContain('ans-card__metric')
  })

  it('名次与样本量在图表的可展开数据表中仍完整可读', () => {
    const chart = read(CHART)
    expect(chart).toContain('<summary>查看数据</summary>')
    expect(chart).toContain('<th v-if="hasRank">名次</th>')
    expect(chart).toContain('{{ row.rank ?? \'-\' }}')
  })

  it('卡片里数字是最重的一档：14px/700/最深字色，名字让到次一档', () => {
    const num = rule(PANEL_SRC, '.ans-card__num')
    expect(num).toContain('font-size: 14px')
    expect(num).toContain('font-weight: 700')
    expect(num).toContain('color: var(--text-1)')

    const name = rule(PANEL_SRC, '.ans-card__name')
    expect(name).toContain('color: var(--text-2)')

    // 轨道是刻度尺，不是主角：8px 的实心条在 12px 的名字旁边太抢眼
    const track = rule(PANEL_SRC, '.ans-card__track')
    expect(track).toContain('height: 6px')
  })
})

describe('③ chatSession：每条助手消息都必须给 shown', () => {
  it('构造消息时 authority 给**全文**、shown 另开一个字段', () => {
    expect(MSG_SRC).toContain('authority: answer.text')
    expect(MSG_SRC).toMatch(/\bshown: '',/)
  })

  it('打字机写的是 shown（写 authority 就等于排版白算）', () => {
    expect(FINALIZE_SRC).toContain('set content(v) { msg.shown = v }')
    expect(FINALIZE_SRC).toContain('const shownText = displayText(answer.text, answer.cards)')
  })

  it('**一个都不许漏**：每个 `role: \'assistant\'` 的消息里都有 shown', () => {
    // 漏一处就是这个后果：那条气泡只剩时间戳（`v-if="msg.shown"` 为假，整块不画），
    // 而出错兜底那条恰恰是最不该消失的一句。所以这里按**构造点**逐个扫。
    const lines = (SESSION_SRC + '\n' + MSG_SRC + '\n' + SEND_SRC).split('\n')
    const sites = []
    lines.forEach((l, i) => { if (/role: 'assistant'/.test(l)) sites.push(i) })
    expect(sites.length, 'chatSession/message.js 里没有 assistant 消息了？').toBeGreaterThanOrEqual(2)
    for (const at of sites) {
      const block = lines.slice(at, at + 60).join('\n')
      expect(block, `第 ${at + 1} 行那条助手消息没给 shown`).toMatch(/\n\s*shown:/)
    }
  })
})

describe('④ 落盘：shown 是派生字段，绝不读磁盘上/打字机里的那一份', () => {
  const answer = () => answerQuestion('成绩最好的前5名是谁', makeStore(), { now: NOW })

  it('toStoredMessages：写盘时按 authority + cards 现算（不是照抄 msg.shown）', () => {
    const a = answer()
    expect(a.cards).toHaveLength(1)
    const want = displayText(a.text, a.cards)
    expect(want, '这条答案本来就会被抑制掉几行，测不到"现算"这件事').not.toBe(a.text)

    const stored = toStoredMessages([
      { id: 1, role: 'assistant', authority: a.text, cards: a.cards,
        // 打字机正好打在第三个字上时用户关窗了 —— 磁盘上绝不能是这一份
        shown: '按学生的加' }
    ])
    expect(stored[0].shown).toBe(want)
    expect(stored[0].authority, 'authority 必须是全文，报告页/复制取的是它').toBe(a.text)
  })

  it('loadMessages：读回时同样现算（旧版本写的会话里压根没有 shown）', () => {
    const a = answer()
    const { messages } = loadMessages([
      { id: 's1', messages: [{ id: 1, role: 'assistant', authority: a.text, cards: a.cards }] }
    ])
    expect(messages[0].shown).toBe(displayText(a.text, a.cards))
  })

  it('磁盘上那个 shown 是坏的（半句话 / 根本是数字）也不影响读回', () => {
    const a = answer()
    for (const bad of ['按学生的加', 42, null, undefined, {}, '']) {
      const { messages } = loadMessages([
        { id: 's1', messages: [{ id: 1, role: 'assistant', authority: a.text, cards: a.cards, shown: bad }] }
      ])
      expect(messages[0].shown, JSON.stringify(bad)).toBe(displayText(a.text, a.cards))
    }
  })

  it('没有 authority（旧会话 / 手工改过的 JSON）时不炸，shown 是空串', () => {
    const stored = toStoredMessages([{ id: 1, role: 'assistant' }])
    expect(stored[0].shown).toBe('')
    const { messages } = loadMessages([{ id: 's1', messages: [{ id: 1, role: 'assistant' }] }])
    expect(messages[0].shown).toBe('')
  })
})
