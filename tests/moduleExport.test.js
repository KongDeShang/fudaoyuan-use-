import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeStore } from './fixtures/aiStore'

/**
 * 模块导出：CSV 本身、回答形状、以及**它到底有没有出现在报告页上**。
 *
 * 最后一环原来是断的：回答正文写着"完整内容见「查看完整报告」"，卡片却是
 * `{ text: csv }` —— 报告页只认 bars/trend，认不出的形状**整块丢掉**，
 * 于是那一页一个字节的 CSV 都没有，而页面上没有任何一处说少了东西。
 * 气泡里那 6 行预览看上去完全正常，所以这个洞一直没人发现（原用例钉的
 * 恰是 `cards[0].text` 这个没人读的字段）。
 *
 * 现在卡片是**指向数据的指针**（模块 id + 当时的行数），报告页在打开的那一刻
 * 按当前数据现生成 —— 正文不进消息，否则整库写盘会被几百 KB 一份的导出撑坏。
 * 下面钉三件事：指针过得了落盘、报告页拿得到**全部**行、数据变过或读不到时写明。
 */

vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__mockStore
}))

// ElMessage 需要 document（node 环境没有）——静默 mock，与 narrateWiring.test.js 同款
vi.mock('element-plus', () => ({
  ElMessage: { success: () => {}, warning: () => {}, info: () => {}, error: () => {} },
  ElMessageBox: { confirm: () => Promise.resolve(), prompt: () => Promise.resolve({ value: '' }) }
}))

import { buildModuleCsv, buildModuleExport, extractModuleId, expandCsvCard } from '../src/renderer/src/utils/ai/moduleExport'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer'
import { buildHtmlReport } from '../src/renderer/src/utils/ai/htmlReport'
import { materializeReportCards } from '../src/renderer/src/utils/ai/chatSession'
import { toStoredMessages, loadMessages } from '../src/renderer/src/utils/ai/conversation'

/** 比气泡里那 6 行预览长得多的一份成绩 —— 才测得出"给全了没有" */
const ROWS = 120
function bigStore () {
  const scores = Array.from({ length: ROWS }, (_, i) => ({
    id: `sc${i}`, studentName: `学生${i}`, subject: '高等数学（一）', score: 60 + (i % 40), fullScore: 100
  }))
  const store = makeStore({ scores })
  globalThis.__mockStore = store
  return store
}

/** 把报告页 `<pre>` 里的内容取回来（它是转义输出的，这里按同一套解回来） */
function preOf (html) {
  const m = /<pre class="csv">([\s\S]*?)<\/pre>/.exec(html)
  expect(m, '报告页里没有 CSV 块').toBeTruthy()
  return m[1]
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

beforeEach(() => { bigStore() })

describe('moduleExport：模块级导出', () => {
  it('导出成绩记录：表头 + 学生标识 + 字段值', () => {
    const r = buildModuleCsv(makeStore(), 'scores')
    expect(r.ok).toBe(true)
    expect(r.rows).toBeGreaterThan(0)
    const lines = r.csv.split('\n')
    // 表头以「学生标识」开头，成绩列含课程名/分数
    expect(lines[0].startsWith('学生标识,')).toBe(true)
    expect(r.csv).toContain('张伟')
    expect(r.csv).toContain('计算机1班')
  })

  it('导的就是库里的全部行（这里没有"只导前 N 条"这种东西）', () => {
    const store = globalThis.__mockStore
    const r = buildModuleCsv(store, 'scores')
    expect(r.rows).toBe(ROWS)
    expect(r.csv.split('\n')).toHaveLength(ROWS + 1) // 表头 + 数据行
  })

  it('未知模块如实说明', () => {
    expect(buildModuleCsv(makeStore(), 'nonexistent').ok).toBe(false)
  })

  it('extractModuleId 长词优先：竞赛获奖 → comp_awards', () => {
    expect(extractModuleId('导出竞赛获奖数据')).toBe('comp_awards')
    expect(extractModuleId('导出成绩数据')).toBe('scores')
    expect(extractModuleId('没有导出意图')).toBeNull()
  })

  it('回答只带指针：{ kind:csv, moduleId, rows }，没有正文字段', () => {
    const d = buildModuleExport(globalThis.__mockStore, { moduleId: 'attendance' })
    expect(d.lines.join('\n')).toContain('考勤记录 · 模块导出')
    expect(d.lines.join('\n')).toContain('共 ')
    expect(d.cards).toHaveLength(1)
    expect(d.cards[0]).toEqual({ kind: 'csv', moduleId: 'attendance', title: '考勤记录 · 完整 CSV', rows: expect.any(Number) })
    // CSV 正文**不许**进消息：一份成绩导出就是几百 KB，会话是整库一起写盘的
    expect(d.cards[0].text).toBeUndefined()
    expect(JSON.stringify(d.cards).length).toBeLessThan(200)
  })

  it('指针过得了落盘：重新打开会话后卡片还在（否则报告页又是空的）', () => {
    const ans = answerQuestion('导出成绩数据', globalThis.__mockStore)
    const stored = toStoredMessages([{ id: 1, role: 'assistant', authority: ans.text, cards: ans.cards }])
    const back = loadMessages([{ messages: stored }])
    expect(back.messages[0].cards).toEqual([{
      kind: 'csv', title: ans.cards[0].title, moduleId: 'scores', rows: ROWS
    }])
  })
})

describe('report：完整 CSV 真的画进了报告页', () => {
  it('画的是**整份** CSV（逐字节等于 buildModuleCsv），不是那 6 行预览', () => {
    const store = globalThis.__mockStore
    const ans = answerQuestion('导出成绩数据', store)
    const html = buildHtmlReport({
      question: '导出成绩数据',
      authority: ans.text,
      cards: materializeReportCards(ans.cards)
    })
    expect(preOf(html)).toBe(buildModuleCsv(store, 'scores').csv)
    // 最后一条记录必然不在气泡那 6 行预览里 —— 它在，说明给的是全量
    expect(preOf(html)).toContain(`学生${ROWS - 1}`)
  })

  it('数据在提问之后变过 → 报告里把两个行数都摆出来', () => {
    const store = globalThis.__mockStore
    const ans = answerQuestion('导出成绩数据', store)
    store.scores.push({ id: 'late', studentName: '后来的', subject: '高数', score: 90, fullScore: 100 })
    const [c] = materializeReportCards(ans.cards)
    expect(c.text).toContain(`提问时是 ${ROWS} 行`)
    expect(c.text).toContain(`${ROWS + 1} 行`)
    expect(c.text).toContain(`学生${ROWS - 1}`) // 正文照旧给全
  })

  it('模块读不出来 → 报告里写明是哪一步、为什么（不是悄悄少一块）', () => {
    const c = expandCsvCard(globalThis.__mockStore, { kind: 'csv', moduleId: '没有这个模块', title: '某某' })
    expect(c.kind).toBe('text')
    expect(c.text).toContain('没有这个模块')
    expect(c.text).toContain('导出定义')
    // 这张卡片照样画得出来 —— 报告页认 text，不是又一块空白
    expect(buildHtmlReport({ authority: 'x', cards: [c] })).toContain('class="csv"')
  })

  it('没有 csv 卡片时原样返回（数组都不换一个，免得每次开报告都重建）', () => {
    const cards = [{ kind: 'bars', title: 't', rows: [{ label: 'a', value: 1, text: '1 分' }] }]
    expect(materializeReportCards(cards)).toBe(cards)
  })
})

describe('answerQuestion 端到端：导出', () => {
  it('「导出成绩数据」命中模块导出', () => {
    const a = answerQuestion('导出成绩数据', globalThis.__mockStore)
    expect(a.plain).toContain('成绩记录 · 模块导出')
    expect(a.plain).toContain('共 ')
  })
})

describe('moduleExport：CSV 公式注入防护', () => {
  it('以 = 开头的字段值前置单引号，导出到 Excel 不会被当公式执行', () => {
    const store = makeStore({
      scores: [{ id: 'inj1', studentName: '张伟', subject: '=WEBSERVICE("http://evil")', score: 90, fullScore: 100 }]
    })
    const r = buildModuleCsv(store, 'scores')
    expect(r.ok).toBe(true)
    expect(r.csv).toContain("'=WEBSERVICE") // 前置 ' 使其成为纯文本
    expect(r.csv.split('\n')[1]).not.toMatch(/^[^,'"]*=WEBSERVICE/) // 单元格首字符不是裸 =
  })

  it('以 + / @ 开头的值同样前置单引号', () => {
    const store = makeStore({
      scores: [
        { id: 'inj2', studentName: '丁一', subject: '+cmd|/c calc', score: 80, fullScore: 100 }
      ]
    })
    const r = buildModuleCsv(store, 'scores')
    // 无逗号/引号的值不套引号，只前置 ' 使其成为纯文本
    expect(r.csv).toContain("'+cmd")
  })

  it('普通值不被误加单引号（不破坏正常导出）', () => {
    const store = makeStore({
      scores: [{ id: 'ok1', studentName: '李四', subject: '高等数学', score: 88, fullScore: 100 }]
    })
    const r = buildModuleCsv(store, 'scores')
    expect(r.csv).toContain('高等数学')
    expect(r.csv).not.toContain("'高等数学")
  })
})
