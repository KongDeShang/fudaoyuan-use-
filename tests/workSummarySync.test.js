import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { makeStore, MONTH } from './fixtures/aiStore'
import { monthRange, collectWorkData, buildSummary, summaryToText } from '../src/renderer/src/utils/workSummary.js'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer'

/**
 * D5 · 工作总结只能有一套数
 *
 * 同一句「本月工作总结」，首页「工作总结」面板（workSummary.js 的八维正文，
 * 也是导出 Word 的那份）与 AI 问答（answerBuilders.buildWorkSummary）原先各算
 * 一套。最扎眼的一处是学业预警：
 *   · 面板按学校制度口径算等级（failCredits ≥10 红、否则黄）→「黄色预警 2 人次」
 *   · AI 按处理状态数 →「学业预警中 1 条」
 * 一个学生、一个月、同一个标题，两个数。用户对着面板问 AI，只会以为其中
 * 一个是错的 —— 而两个都没错，是两套口径。
 *
 * 现在 AI 那三个维度（谈话/考勤/预警/班会）直接取 `collectWorkData`，
 * 这里核的就是**两条产物的数字逐项相等**，而不是各自对着字面量。
 * 对着字面量只能证明"今天算对了"，对着彼此才能证明"不会分家"。
 */

const R = monthRange()

/** 把面板正文按节标题取出来，拼成一段好查找的文本 */
function panelText(store = makeStore()) {
  return summaryToText(buildSummary(collectWorkData(store, R), 'month'))
}

/** AI 的工作总结回答（走真实意图路由，不是直接调 builder） */
function aiText(store = makeStore(), q = '本月工作总结') {
  return answerQuestion(q, store).text
}

/** 从模板里抠出第一个数字 */
function num(text, re, label) {
  const m = re.exec(text)
  expect(m, `面板正文里没找到「${label}」`).toBeTruthy()
  return Number(m[1])
}

describe('D5 · 面板与 AI 的同一个数字必须相同', () => {
  it('谈话：人次与覆盖学生数', () => {
    const panel = panelText()
    const count = num(panel, /开展谈心谈话 (\d+) 人次/, '谈话人次')
    const students = num(panel, /覆盖 (\d+) 名学生/, '谈话覆盖')
    const ai = aiText()
    expect(ai).toContain(`谈心谈话 ${count} 人次`)
    expect(ai).toContain(`覆盖 ${students} 名学生`)
  })

  it('考勤：异常总数与请假/缺勤/迟到', () => {
    const panel = panelText()
    const total = num(panel, /考勤异常共 (\d+) 人次/, '考勤异常')
    const m = /其中请假 (\d+)、缺勤 (\d+)、迟到 (\d+)/.exec(panel)
    expect(m, '面板正文里没找到考勤分类').toBeTruthy()
    const ai = aiText()
    expect(ai).toContain(`考勤异常 ${total} 人次`)
    expect(ai).toContain(`请假 ${m[1]}、缺勤 ${m[2]}、迟到 ${m[3]}`)
  })

  it('学业预警：两边都是"黄/红"制度口径，不是一边"预警中 N 条"', () => {
    // 造一条本月内、红色（failCredits ≥10）的预警，把两种口径分得开：
    // 按 status 数会得到 1，按等级数会得到 1 红 1 黄 —— 数字不同的那一次才是有效的对照。
    const store = makeStore({
      warnhelp: [
        { id: 'w1', studentName: '丁一', status: '预警中', failCredits: 12, date: `${MONTH}-05` },
        { id: 'w2', studentName: '李四', status: '已帮扶', failCredits: 6, date: `${MONTH}-06` }
      ]
    })
    const panel = panelText(store)
    const yellow = num(panel, /黄色预警 (\d+) 人次/, '黄色预警')
    const red = num(panel, /红色预警 (\d+) 人次/, '红色预警')
    expect([yellow, red]).toEqual([1, 1])

    const ai = aiText(store)
    expect(ai).toContain(`黄色预警 ${yellow} 人次`)
    expect(ai).toContain(`红色预警 ${red} 人次`)
    // 旧说法（处理状态）在 AI 那边不许再出现
    expect(ai).not.toContain('学业预警中')
  })

  it('学业预警：本期没有记录时两边都说"暂无"，不留一个空标题', () => {
    const store = makeStore({ warnhelp: [] })
    expect(panelText(store)).toContain('暂无学业预警记录')
    const ai = aiText(store)
    // AI 那边不重复报时段：第一行标题已经带着范围（「本月（2026-10-01 ~ …）」）
    expect(ai).toContain('学业预警：暂无记录')
  })

  it('班会：总数与主题班会/团日两项', () => {
    const store = makeStore({
      meeting: [
        { id: 'm1', title: '开学第一课', kind: '主题班会', date: `${MONTH}-03` },
        { id: 'm2', title: '团日', kind: '团日活动', date: `${MONTH}-04` }
      ]
    })
    const panel = panelText(store)
    const total = num(panel, /共开展班级活动 (\d+) 次/, '班级活动')
    const classMeeting = num(panel, /主题班会 (\d+) 次/, '主题班会')
    const league = num(panel, /团日活动 (\d+) 次/, '团日活动')

    const ai = aiText(store)
    expect(ai).toContain(`班级活动 ${total} 次`)
    expect(ai).toContain(`主题班会 ${classMeeting}`)
    expect(ai).toContain(`团日 ${league}`)
  })

  it('时段跟着走：问"上月工作总结"时用的是上月的数据，不是本月的', () => {
    const store = makeStore()
    const ans = answerQuestion('上月工作总结', store)
    expect(ans.text).toContain('上个月')
    // 本月那两条谈话（fixture 里 `${MONTH}-05/08`）不该被算进来；fixture 上月固定 1 条
    expect(ans.text).not.toContain('谈心谈话 2 人次')
    expect(ans.text).toContain('谈心谈话 1 人次')
  })
})

describe('D5 · AI 那侧不再自己算这套数（源码级）', () => {
  const src = readFileSync(
    new URL('../src/renderer/src/ai-core/answerBuilders.js', import.meta.url),
    'utf8'
  )
  // 只切出 buildWorkSummary 这一段的正文（从函数头到 warnPhrase 之前）：
  // 别的 builder 里出现 status === '预警中' 是另一回事（那问的是"当前在档状态"，
  // 不属工作总结的时段口径），不该被这条断言连坐。
  const fn = src.slice(
    src.indexOf('export function buildWorkSummary'),
    src.indexOf('function warnPhrase')
  )

  it('它确实取了 collectWorkData（唯一的那份聚合）', () => {
    expect(fn).toContain('collectWorkData(store, range)')
    expect(src).toMatch(/import \{ collectWorkData \} from '\.\.\/utils\/workSummary'/)
  })

  it('它不再自己数谈话/考勤/班会（那些判定只该留在 workSummary.js 里）', () => {
    expect(fn).not.toMatch(/store\.talks \|\| \[\]\)\.filter/)
    expect(fn).not.toMatch(/attTypeCount/)
    expect(fn).not.toMatch(/meetingsByKind/)
  })

  it('它不再按 status === 预警中 数预警（那正是两套口径的来处）', () => {
    expect(fn).not.toContain("status === '预警中'")
  })
})
