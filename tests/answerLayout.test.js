import { describe, it, expect } from 'vitest'
import {
  displayLines, splitNumbers, cardTitleRedundant, hasDetail
} from '../src/renderer/src/utils/ai/answerLayout.js'
import { renderShape, bubbleBars, bubblePoints, bubbleNote, cardRowCount } from '../src/renderer/src/utils/ai/answerShape.js'
import { parseShape } from '../src/renderer/src/utils/ai/queryShape.js'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { extractNumbers } from '../src/renderer/src/utils/ai/narrateValidators.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 批次八 · 8B：回答排版的**纯函数**部分。
 *
 * 这一批改的是"同一段内容被印了两遍"这件事（正文一遍、卡片一遍，首行甚至三遍），
 * 所以最危险的失败不是排版难看，而是**某个数字被顺手抹掉**：
 * 屏幕上少了一条名次、少了一个百分比，没有任何报错、没有任何痕迹，
 * 而且看起来完全正常 —— 少一条的榜单和本来就只有四条条的榜单长得一模一样。
 *
 * 所以下面一半的用例在钉"该抑制的抑制了"，另一半在钉"不许抑制过头"，
 * 其中 `信息不丢` 那一条是唯一的兜底断言：可见文字 + 画出来的卡片行，
 * 数字集合必须仍然覆盖答案里的**全部**数字。
 */

/* ────────────── 与 answerShape.test.js 同一份手工数据 ────────────── */

const STUDENTS = [
  { name: '张伟', class: '计算机1班', gender: '男' },
  { name: '丁一', class: '计算机1班', gender: '男' },
  { name: '李四', class: '计算机2班', gender: '女' },
  { name: '王芳', class: '计算机2班', gender: '女' }
]
const lookup = (n) => STUDENTS.find((s) => s.name === n) || null
const NOW = new Date('2026-10-15T10:00:00')
const opts = { lookup, now: NOW }

const SCORES = [
  { studentName: '张伟', subject: '高等数学（一）', score: 80, fullScore: 100, credit: 4, date: '2026-09-10' },
  { studentName: '丁一', subject: '高等数学（一）', score: 40, fullScore: 100, credit: 4, date: '2026-09-11' },
  { studentName: '李四', subject: '数据结构', score: 90, fullScore: 100, credit: 4, date: '2026-09-12' },
  { studentName: '王芳', subject: '数据结构', score: 90, fullScore: 100, credit: 4, date: '2026-08-12' }
]

const shapeOf = (q, ctx) => parseShape(q, ctx)
const draftOf = (q, rows = SCORES) => renderShape('scores', rows, shapeOf(q), opts).draft

const TALK_ROWS = [
  { studentName: '张伟', date: '2026-10-05' },
  { studentName: '丁一', date: '2026-09-05' }
]

/* ───────────────────── ① splitNumbers ───────────────────── */

describe('① splitNumbers：只强调**独立**的数字', () => {
  it('无损：拼回去逐字等于入参', () => {
    const cases = [
      '按科目分组（共 3 组，按条数降序）：',
      '1. 李四（计算机2班） 90 分',
      '计算机1班：2 条，加权平均分 65.3 分',
      '近 6 个月的趋势（2026-05 ~ 2026-10）：共 2 次',
      '本月出勤率 算不出',
      '',
      '没有数字的一句话'
    ]
    for (const s of cases) {
      const parts = splitNumbers(s)
      expect(parts.map((p) => p.text).join(''), s).toBe(s)
    }
  })

  it('空串给空数组（不是 [{text:""}］——视图会多画一个空 span）', () => {
    expect(splitNumbers('')).toEqual([])
    expect(splitNumbers(null)).toEqual([])
    expect(splitNumbers(undefined)).toEqual([])
  })

  it('该强调的：分值、百分比、天数、名次', () => {
    const nums = (s) => splitNumbers(s).filter((p) => p.num).map((p) => p.text)
    expect(nums('加权平均分 90 分')).toEqual(['90'])
    expect(nums('本月出勤率 71.9%')).toEqual(['71.9%'])
    expect(nums('第 3 名')).toEqual(['3'])
    expect(nums('共 12 条')).toEqual(['12'])
  })

  it('不该强调的：姓名里的数字、日期、序号 —— 那些数字是名字的一部分', () => {
    const nums = (s) => splitNumbers(s).filter((p) => p.num).map((p) => p.text)
    // 「计算机2班」「24机械1班」是**班名**，把 2 和 24 单独加粗读起来像口吃
    expect(nums('计算机2班')).toEqual([])
    expect(nums('24机械1班')).toEqual([])
    // 日期整串是一个词，拆开强调 2026 没有意义
    expect(nums('2026-10-08')).toEqual([])
    // 行首的「1.」是序号，不是数字（强调它反而像把榜单行号当数据）
    expect(nums('1. 李四 90 分')).toEqual(['90'])
    // 粘成一串的版本号：`2.0.1` 里的每一段两边都粘着 `.`，整串都不强调
    expect(nums('版本 2.0.1')).toEqual([])
  })

  it('版本号 `2.0` 是一个整体数字（强调它，但不把那个 0 单独拿出来）', () => {
    // `.` 与 `-` 算粘连字符，代价就在这里：`2.0` 被当成**一个**记号，
    // 而不是 `2` + `.` + `0` 三段。这正是想要的 —— 单说"2"或"0"都没意义。
    expect(splitNumbers('版本 2.0').filter((p) => p.num).map((p) => p.text)).toEqual(['2.0'])
  })

  it('标记位与切段一致：num 的片段连起来正是原文里的那些数字', () => {
    const s = '按科目分组（共 3 组）：数据结构 78.5 分，高等数学（一） 52 分'
    const nums = splitNumbers(s).filter((p) => p.num).map((p) => p.text)
    expect(nums).toEqual(['3', '78.5', '52'])
    // 而且每个 num 片段都真的出现在原文里（防切片偏一位）
    for (const n of nums) expect(s).toContain(n)
  })
})

/* ───────────────────── ② displayLines ───────────────────── */

describe('② displayLines：只抑制"卡片里画得出来"的那些行', () => {
  it('排名：明细行进 hidden，提要行与括注行都留着', () => {
    const d = draftOf('成绩最好的前5名是谁')
    const out = displayLines(d.lines.join('\n'), d.cards)
    expect(out.lead).toBe(d.lines[0])
    // 「（能排的学生共 4 名，已全部列出）」是**括注**，卡片上没有这一条 ——
    // 抑制它等于把那句话吞掉，而它正是"为什么只有四行"的唯一解释
    expect(out.body).toEqual(['（能排的学生共 4 名，已全部列出）'])
    expect(out.hidden.map((l) => l.trim()[0])).toEqual(['1', '2', '3', '4'])
  })

  it('分组：每个分组行都被抑制（卡片里每根柱子都画了）', () => {
    const d = draftOf('各科成绩怎么样')
    const out = displayLines(d.lines.join('\n'), d.cards)
    expect(out.lead).toBe(d.lines[0])
    expect(out.body).toEqual([])
    expect(out.hidden).toHaveLength(d.lines.length - 1)
  })

  it('对比：两根柱子与**差值那句**都进 hidden（它们都在卡片里各印一遍）', () => {
    const d = draftOf('男生和女生的成绩哪个好')
    const c = d.cards[0]
    expect(c.delta).toBe(d.lines[d.lines.length - 1])
    const out = displayLines(d.lines.join('\n'), d.cards)
    expect(out.body).toEqual([])
    expect(out.hidden).toContain(c.delta)
    expect(out.hidden).toHaveLength(d.lines.length - 1)
  })

  it('趋势：六个月份行被抑制（卡片六根柱子都在）', () => {
    const d = renderShape('talks', TALK_ROWS, shapeOf('近6个月的谈话趋势', { now: NOW }), opts).draft
    expect(d.cards[0].points).toHaveLength(6)
    const out = displayLines(d.lines.join('\n'), d.cards)
    expect(out.lead).toBe(d.lines[0])
    expect(out.body).toEqual([])
    expect(out.hidden).toHaveLength(6)
  })

  it('榜长超过十二：**一行也不抑制**', () => {
    // 气泡只画前十二根柱子，`bubbleNote()` 会写一句「完整数字见上面的文字」。
    // 抑制了正文，那句话就成了假话，而且第 13 名以后**凭空消失**。
    const many = Array.from({ length: 20 }, (_, i) => ({
      studentName: `学生${i}`, subject: '高数', score: 60 + i, fullScore: 100, credit: 4
    }))
    const d = draftOf('成绩最好的前20名是谁', many)
    const c = d.cards[0]
    expect(cardRowCount(c)).toBe(20)
    expect(bubbleBars(c)).toHaveLength(12)
    expect(bubbleNote(c)).toContain('完整数字见上面的文字')

    const out = displayLines(d.lines.join('\n'), d.cards)
    expect(out.hidden).toEqual([])
    expect(out.body).toEqual(d.lines.slice(1))
  })

  it('第 0 行永远不进 hidden —— 哪怕它恰好等于卡片标题', () => {
    const d = draftOf('各科成绩怎么样')
    expect(d.cards[0].title).toBe(d.lines[0].replace(/[：:]\s*$/, ''))
    const out = displayLines(d.lines.join('\n'), d.cards)
    expect(out.hidden).not.toContain(d.lines[0])
    expect(out.lead).toBe(d.lines[0])
  })

  it('没有卡片 / 卡片行被截断成空：原样返回，一行不动', () => {
    const d = draftOf('各科成绩怎么样')
    const text = d.lines.join('\n')
    for (const cards of [[], null, undefined, [{ kind: 'bars', title: 'x', rows: [] }]]) {
      const out = displayLines(text, cards)
      expect(out.body, JSON.stringify(cards)).toEqual(d.lines.slice(1))
      expect(out.hidden).toEqual([])
    }
  })

  it('卡片行的 label 或 text 是空的：不许把整段吞掉', () => {
    // 空的 label 会让 `includes('')` 恒真 —— 那会把每一条正文都当成"重复行"，
    // 整段回答只剩提要和一张卡片。这条守的是那个恒真。
    const text = '标题：\n甲：1 条\n乙：2 条'
    const out = displayLines(text, [{ kind: 'bars', title: '标题', rows: [{ label: '', value: 1, text: '' }] }])
    expect(out.body).toEqual(['甲：1 条', '乙：2 条'])
  })

  it('空答案 / 没有换行的答案不炸', () => {
    expect(displayLines('', [])).toEqual({ lead: '', body: [], hidden: [] })
    expect(displayLines(null, [])).toEqual({ lead: '', body: [], hidden: [] })
    const one = displayLines('只有一行：', [])
    expect(one).toEqual({ lead: '只有一行：', body: [], hidden: [] })
  })

  it('多意图（卡片不止一张）：**一行都不抑制**，正文仍是那三段的分组说明', () => {
    // 这条是整条规则里唯一"宁可少做"的地方，理由写在 answerLayout 的 displayLines：
    // 多意图的正文里，各段标题**逐字相同**（形状名里没有量纲），
    //   按班级分组（共 2 组，按条数降序）：   ← 成绩
    //   计算机1班：2 条，加权平均分 65.3 分
    //   按班级分组（共 2 组，按条数降序）：   ← 考勤（没有任何字说这是考勤）
    //   计算机1班：2 人，本月出勤率 50%
    // 区分两段全靠明细行。抑制掉之后只剩两行一模一样的话 ——
    // 比不抑制**更难读**，而卡片那边三张标题也一样，只靠 metric 才分得开。
    const a = answerQuestion('成绩、考勤、谈话按班级分组', makeStore(), { now: NOW })
    const out = displayLines(a.text, a.cards)
    expect(a.cards).toHaveLength(3)
    expect(out.hidden).toEqual([])
    expect(out.body).toEqual(a.text.split('\n').slice(1))
    // 顺带钉住上面那段注释里的前提：各段标题真的逐字相同。哪天 answerShape
    // 给分段标题带上栏目名（那才是更好的修法），这条会红 —— 那时应当回来
    // 把"一张卡才抑制"放宽成"标题不重名才抑制"。
    expect(new Set(a.cards.map((c) => c.title)).size).toBe(1)
    // 分得开三张卡的是 metric，界面上是这么印的（见 AiChatPanel 的 .ans-card__metric）
    expect(a.cards.map((c) => c.metric)).toEqual(['加权平均分', '本月缺勤占比', undefined])
  })

  it('csv 卡（rows 是个**数字**）不许把渲染带崩', () => {
    // 模块导出的回答带一张 csv 卡，它的 `rows` 记的是行数而不是行数组。
    // 顺手拿它去 `.slice` 会抛 `slice is not a function` —— 调用方是渲染，
    // 抛出去就是整个消息区白屏。所以 drawnRows 必须先按 kind 筛一遍。
    const card = { kind: 'csv', title: '完整 CSV', moduleId: 'm1', rows: 7 }
    expect(() => displayLines('标题：\n正文一行', [card])).not.toThrow()
    expect(displayLines('标题：\n正文一行', [card]).body).toEqual(['正文一行'])
    expect(hasDetail([card])).toBe(false)
  })

  it('卡片把这些样都画出来了 —— 名次 / 样本量 / 度量名就是为此带上的', () => {
    // 这三样是"抑制"的**依据**：卡片上写着，正文那一行才可以去掉。
    const rank = draftOf('成绩最好的前5名是谁')
    expect(rank.cards[0].rows.map((r) => r.rank)).toEqual([1, 2, 3, 4])
    expect(displayLines(rank.lines.join('\n'), rank.cards).hidden).toHaveLength(4)

    const group = draftOf('各科成绩怎么样')
    expect(group.cards[0].rows.every((r) => r.meta)).toBe(true)
    expect(group.cards[0].metric).toBe('加权平均分')
    expect(displayLines(group.lines.join('\n'), group.cards).hidden).toHaveLength(2)
  })

  it('卡片上少画一样，那一行就**留着**：名次', () => {
    // 把 rank 抽掉，模拟"卡片只画名字和分数"的老样子。这时正文一行都不能少 ——
    // 注意「2. 王芳（计算机2班） 90 分」里的 2 与班名里的 2 **是同一个数字**，
    // 只按"数字都在卡片上"判会把这个假象当成覆盖，把名次悄悄抹掉。
    const d = draftOf('成绩最好的前5名是谁')
    const stripped = [{
      ...d.cards[0],
      rows: d.cards[0].rows.map((r) => ({ label: r.label, value: r.value, text: r.text }))
    }]
    const out = displayLines(d.lines.join('\n'), stripped)
    expect(out.hidden).toEqual([])
    expect(out.body).toEqual(d.lines.slice(1))
  })

  it('卡片上少画一样，那一行就**留着**：样本量', () => {
    const d = draftOf('各科成绩怎么样')
    const stripped = [{
      ...d.cards[0],
      rows: d.cards[0].rows.map((r) => ({ label: r.label, value: r.value, text: r.text }))
    }]
    const out = displayLines(d.lines.join('\n'), stripped)
    expect(out.hidden).toEqual([])
    expect(out.body).toEqual(d.lines.slice(1))
  })

  it('卡片上少画一样，那一行就**留着**：度量名', () => {
    // 量完「数据结构 78.5 分」之后不知道这是什么数的柱子 —— 所以度量名不在卡片上时，
    // 正文那一行（写着「加权平均分」）必须留着
    const d = draftOf('各科成绩怎么样')
    const { metric, ...noMetric } = d.cards[0]
    expect(metric).toBe('加权平均分')
    const out = displayLines(d.lines.join('\n'), [noMetric])
    expect(out.hidden).toEqual([])
  })
})

/* ────────────── ③ 信息不丢（这一批唯一的兜底断言）────────────── */

describe('③ 抑制之后，数字一个都不许少', () => {
  /**
   * 屏幕上真能看到的所有字：提要 + 正文 + 卡片画出来的行 + 卡片那句差值。
   *
   * `rank` / `meta` 也要算进来 —— 它们是 `.ans-card__rank` / `.ans-card__meta`
   * 画出来的（面板源码里有断言钉着这两个类名真的在模板里）。漏掉它们，
   * 这条断言就会以为"名次和样本量丢了"，而其实卡片上写着。
   */
  function visibleText(authority, cards) {
    const { lead, body } = displayLines(authority, cards)
    const parts = [lead, ...body]
    for (const c of Array.isArray(cards) ? cards : []) {
      if (!c) continue
      const drawn = c.kind === 'trend' ? bubblePoints(c) : bubbleBars(c)
      for (const row of drawn) {
        parts.push(String(row.label || ''), String(row.text || ''))
        if (row.rank != null) parts.push(String(row.rank))
        if (row.meta) parts.push(String(row.meta))
      }
      if (c.delta) parts.push(c.delta)
    }
    return parts.join('\n')
  }

  const CASES = [
    ['各科成绩怎么样'],
    ['成绩最好的前5名是谁'],
    ['男生和女生的成绩哪个好'],
    ['成绩、考勤、谈话按班级分组']
  ]

  for (const [q] of CASES) {
    it(`「${q}」：可见文字仍覆盖答案里全部数字`, () => {
      const a = answerQuestion(q, makeStore(), { now: NOW })
      const seen = new Set(extractNumbers(visibleText(a.text, a.cards)))
      const missing = a.numbers.filter((n) => !seen.has(n))
      expect(missing, `这些数字被抑制掉了：${missing.join('、')}`).toEqual([])
    })
  }

  it('榜长二十名时尤其要守：正文那一行也没被抹掉', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      studentName: `学生${i}`, subject: '高数', score: 60 + i, fullScore: 100, credit: 4
    }))
    const a = answerQuestion('成绩最好的前20名是谁', makeStore({ scores: many }), { now: NOW })
    const seen = new Set(extractNumbers(visibleText(a.text, a.cards)))
    const missing = a.numbers.filter((n) => !seen.has(n))
    expect(missing).toEqual([])
  })
})

/* ───────────────────── ④ 卡片标题要不要藏 ───────────────────── */

describe('④ cardTitleRedundant：只在"标题纯属重复"时才藏', () => {
  it('单卡且标题就是提要 → 藏', () => {
    const d = draftOf('各科成绩怎么样')
    expect(cardTitleRedundant(d.lines[0], d.cards)).toBe(true)
  })

  it('三张同名卡 → 一律保留（标题是"这张是哪一段"的唯一线索）', () => {
    const a = answerQuestion('成绩、考勤、谈话按班级分组', makeStore(), { now: NOW })
    expect(a.cards).toHaveLength(3)
    expect(new Set(a.cards.map((c) => c.title)).size).toBe(1)
    expect(cardTitleRedundant(a.text.split('\n')[0], a.cards)).toBe(false)
  })

  it('没有卡片 / 标题对不上 → 保留', () => {
    expect(cardTitleRedundant('提要：', [])).toBe(false)
    expect(cardTitleRedundant('提要：', [{ kind: 'bars', title: '另一句话', rows: [] }])).toBe(false)
    expect(cardTitleRedundant('', [{ kind: 'bars', title: '', rows: [] }])).toBe(false)
  })

  it('去尾冒号后相等也算重复（正文行尾都有冒号，卡片标题没有）', () => {
    expect(cardTitleRedundant('按科目分组（共 2 组）：', [{ kind: 'bars', title: '按科目分组（共 2 组）', rows: [] }])).toBe(true)
    expect(cardTitleRedundant('按科目分组（共 2 组）：', [{ kind: 'bars', title: '按科目分组（共 3 组）', rows: [] }])).toBe(false)
  })
})

/* ───────────────────── ⑤ hasDetail ───────────────────── */

describe('⑤ hasDetail：这一段有没有明细要画', () => {
  it('画了行就算（**被截断的也算** —— 它确实画了十二根柱子）', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      studentName: `学生${i}`, subject: '高数', score: 60 + i, fullScore: 100, credit: 4
    }))
    const d = draftOf('成绩最好的前20名是谁', many)
    // 被截断 ⇒ displayLines 一行都不抑制，但「明细」这个小标题照样要印，
    // 否则十二根柱子会孤零零挂在正文下面，没人知道那是"明细"
    expect(displayLines(d.lines.join('\n'), d.cards).hidden).toEqual([])
    expect(hasDetail(d.cards)).toBe(true)
  })

  it('没有卡片、空卡片、只有零行 → 没有明细', () => {
    for (const cards of [[], null, undefined, [{ kind: 'bars', title: 'x', rows: [] }], [{ kind: 'trend', points: [] }]]) {
      expect(hasDetail(cards), JSON.stringify(cards)).toBe(false)
    }
  })

  it('趋势有柱子 → 有明细', () => {
    const d = renderShape('talks', TALK_ROWS, shapeOf('近6个月的谈话趋势', { now: NOW }), opts).draft
    expect(hasDetail(d.cards)).toBe(true)
  })
})
