import { describe, it, expect } from 'vitest'
import {
  buildHtmlReport, escHtml, wantsReport, matchShape, REPORT_SHAPES
} from '../src/renderer/src/utils/ai/htmlReport'

describe('escHtml：本地数据也要转义，报告页不能有注入点', () => {
  it('转义 < > & " \' 五类字符', () => {
    expect(escHtml('<img onerror=alert(1)>')).toBe('&lt;img onerror=alert(1)&gt;')
    expect(escHtml('"双引号" & 与号')).toBe('&quot;双引号&quot; &amp; 与号')
    expect(escHtml("a'b")).toBe('a&#39;b')
  })
  it('null / undefined / 数字转成空串或字符串，不抛错', () => {
    expect(escHtml(null)).toBe('')
    expect(escHtml(undefined)).toBe('')
    expect(escHtml(0)).toBe('0')
  })
})

describe('wantsReport：值不值得开报告页', () => {
  it('正文少于 6 行且无卡片 → 不开（聊天框自己放得下）', () => {
    expect(wantsReport({ authority: 'a\nb\nc\nd\ne' })).toBe(false)
    expect(wantsReport({})).toBe(false)
    expect(wantsReport(null)).toBe(false)
  })
  it('正文 ≥6 行 → 开', () => {
    expect(wantsReport({ authority: 'a\nb\nc\nd\ne\nf' })).toBe(true)
  })
  it('带结构化卡片 → 开（卡片在聊天框里是迷你版，报告页看全）', () => {
    expect(wantsReport({ authority: '一行', cards: [{ kind: 'bars', rows: [] }] })).toBe(true)
  })
})

describe('buildHtmlReport：一份完整的零依赖 HTML 文档', () => {
  const base = {
    question: '24安全1班 和 24材料1班 的成绩对比',
    authority: '筛选条件：本月（2026-10-01 ~ 2026-10-31）\n24安全1班 比 24材料1班 平均分高 1.2 分',
    cards: [{
      kind: 'bars',
      title: '两个班的平均分对比',
      rows: [
        { label: '24安全1班', value: 80, text: '80 分' },
        { label: '24材料1班', value: 78.8, text: '78.8 分' }
      ],
      delta: '24安全1班 比 24材料1班 平均分高 1.2 分'
    }],
    refs: [{ label: '成绩管理', route: '/scores' }],
    time: '10:30'
  }

  it('是完整文档：DOCTYPE、html、lang、meta viewport、闭合标签', () => {
    const h = buildHtmlReport(base)
    expect(h.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(h).toContain('<html lang="zh-CN">')
    expect(h).toContain('name="viewport"')
    expect(h).toContain('</html>')
    expect(h).toContain('<title>')
  })

  it('正文每一行都在报告里（且被转义后出现）', () => {
    const h = buildHtmlReport(base)
    expect(h).toContain('筛选条件：本月（2026-10-01 ~ 2026-10-31）')
    expect(h).toContain('24安全1班 比 24材料1班 平均分高 1.2 分')
  })

  it('卡片的值逐字带进报告（与聊天框同一批数字，只摆不重算）', () => {
    const h = buildHtmlReport(base)
    expect(h).toContain('80 分')
    expect(h).toContain('78.8 分')
    expect(h).toContain('两个班的平均分对比')
    expect(h).toContain('class="card-delta"')
    expect(h).toContain('24安全1班 比 24材料1班 平均分高 1.2 分')
  })

  it('卡片有多少行就画多少行 —— 报告页**不**沿用聊天框那条 12 条上限', () => {
    // 报告页的存在理由就是"看全"（见本文件 wantsReport 那条用例与 htmlReport.js
    // 文件头）。原来卡片在数据层被截到 12 条，于是这里画的也是 12 根柱子：
    // 标题写着「取前 100 名」的图只有 12 根，页面上没有任何一处说明少了 88 条。
    const rows = Array.from({ length: 100 }, (_, i) => ({
      label: `学生${i + 1}`, value: 100 - i, text: `${100 - i} 分`
    }))
    const h = buildHtmlReport({
      authority: '按学生的加权平均分排名（取前 100 名，从高到低）：',
      cards: [{ kind: 'bars', title: '排名', unit: '分', rows }]
    })
    expect((h.match(/class="bar-row"/g) || [])).toHaveLength(100)
    // 概览三项也是按全部行算的（原来按那 12 行算，"项数"会印成 12）
    expect(h).toContain('<b>100</b><em>项</em>')
  })

  it('trend 卡片走 SVG 折线面积图，标签只留认年月的部分', () => {
    const h = buildHtmlReport({
      authority: '近 6 个月的趋势\n2026-05：0 条',
      cards: [{ kind: 'trend', title: '谈话趋势', unit: '次', points: [
        { label: '2026-05', value: 0, text: '0 次' },
        { label: '2026-10', value: 3, text: '3 次' }
      ] }]
    })
    expect(h).toContain('class="trend-svg"')
    expect(h).toContain('<linearGradient')
    expect(h).toContain('5月')
    expect(h).toContain('10月')
    expect(h).toContain('3 次')
  })

  it('页面入口 refs 渲染成链接，route 转义防注入', () => {
    const h = buildHtmlReport({ ...base, refs: [{ label: '成绩管理', route: '/scores" onclick="x' }] })
    expect(h).toContain('class="ref"')
    expect(h).not.toContain('onclick="x')
    expect(h).toContain('成绩管理')
  })

  it('question 出现在页头徽标与 h1，time 显示', () => {
    const h = buildHtmlReport(base)
    expect(h).toContain('权威结论 · 本机数据算出')
    expect(h).toContain('<h1 class="report-question">24安全1班 和 24材料1班 的成绩对比</h1>')
    expect(h).toContain('10:30')
  })
})

/* ══════════════ 批次三 · 3A：形态版式 ══════════════ */

/**
 * 这一组钉一件事：**版式变了，数字不能变**。
 *
 * 报告页最坏的失败不是画得难看，是同一个量在两处长得不一样（差一位小数就够），
 * 用户不知道该信哪个。所以下面每条都拿"卡片行里那个 text"逐字对，
 * 而不是断言"页面里出现过 88.5 分" —— 后者在格式化分叉时照样能过。
 */

const bars = (rows, extra = {}) => ({
  kind: 'bars', title: '排名', unit: '分', rows, ...extra
})
const student = (i, v) => ({ label: `学生${i}`, value: v, text: `${v} 分` })

describe('3A · matchShape：形态由引擎给的视角决定，不按卡片猜', () => {
  it('四个视角各映射到自己的版式', () => {
    expect(matchShape({ shapeMode: 'rank' })).toBe('ranking')
    expect(matchShape({ shapeMode: 'trend' })).toBe('timeline')
    expect(matchShape({ shapeMode: 'compare' })).toBe('compare')
    expect(matchShape({ shapeMode: 'group' })).toBe('distribution')
  })

  it('没抽到视角（概览类回答）返回 null —— 逐卡渲染，逐字维持原样', () => {
    expect(matchShape({})).toBeNull()
    expect(matchShape({ shapeMode: null })).toBeNull()
    expect(matchShape()).toBeNull()
    // 卡片自己长得像排名也不算数：一张 bars 卡片既可能是排名也可能是分组，
    // 按它猜就会把榜单画成分布 —— 而两种画法都"看着挺对"
    expect(matchShape({ cards: [bars([student(1, 90)])] })).toBeNull()
  })

  it('⚠️ 人均不映射到排名版式', () => {
    // 人均的答案是一个标量（"平均每人 0.3 门"），answerShape 明确不给它卡片。
    // 映射成排名的话，报告页会冒出一张"记录里没有算得出这个指标的条目、
    // 所以排不出名次"的空态卡 —— 数据好得很，是这一形态本来就没有图。
    expect(matchShape({ shapeMode: 'percapita' })).toBeNull()
    const h = buildHtmlReport({ authority: '不及格记录数人均：平均每人 0.3 门\n（按 4 名有记录的学生算：合计 1 门 ÷ 4 人）', shapeMode: 'percapita', cards: [] })
    expect(h).not.toContain('class="card card--empty"')
    expect(h).toContain('平均每人 0.3 门')
  })

  it('四种版式都有名字，改了名字要跟着改路由', () => {
    expect(REPORT_SHAPES).toEqual(['ranking', 'timeline', 'compare', 'distribution'])
  })
})

describe('3A · 排名版式：前三名戴牌，其余进表', () => {
  it('前三名摆成大数字并带名次牌，第 4 名起进表格', () => {
    const rows = [student(1, 95), student(2, 90), student(3, 85), student(4, 70), student(5, 60)]
    const h = buildHtmlReport({ authority: '按学生的加权平均分排名', shapeMode: 'rank', cards: [bars(rows)] })
    expect(h).toContain('class="metric metric--m1"')
    expect(h).toContain('class="metric metric--m2"')
    expect(h).toContain('class="metric metric--m3"')
    // 4 名起进表：名次是行下标来的，数值逐字来自卡片的 text
    expect(h).toContain('class="tbl tbl--rank"')
    expect(h).toContain('<td>4</td><td>学生4</td><td>70 分</td>')
    expect(h).toContain('<td>5</td><td>学生5</td><td>60 分</td>')
    // 前三名不再在表里重复一遍（同一批数字上下摆两遍会显得像忘了删草稿）
    expect(h).not.toContain('<td>1</td>')
  })

  it('不足三人时有多少画多少，不出现空的名次格', () => {
    const h = buildHtmlReport({ authority: 'x', shapeMode: 'rank', cards: [bars([student(1, 95), student(2, 90)])] })
    expect(h).toContain('class="metric metric--m1"')
    expect(h).toContain('class="metric metric--m2"')
    expect(h).not.toContain('class="metric metric--m3"')
    expect(h).not.toContain('class="tbl')
  })

  it('超过 10 行折起来，摘要上写明有多少行', () => {
    const rows = Array.from({ length: 14 }, (_, i) => student(i + 1, 100 - i))
    const h = buildHtmlReport({ authority: 'x', shapeMode: 'rank', cards: [bars(rows)] })
    expect(h).toContain('<details class="fold"><summary>展开其余 11 行</summary>')
    // 折起来不等于丢：14 行的数字一个不少
    expect((h.match(/<td>学生\d+<\/td>/g) || [])).toHaveLength(11)
  })

  it('只有一行时也给一格 —— 排名榜的第一名总得看得见', () => {
    const h = buildHtmlReport({ authority: 'x', shapeMode: 'rank', cards: [bars([student(1, 95)])] })
    expect(h).toContain('95 分')
    expect(h).not.toContain('class="metric metric--m2"')
  })

  it('姓名照旧转义（榜单上的名字来自用户数据）', () => {
    const h = buildHtmlReport({
      authority: 'x', shapeMode: 'rank',
      cards: [bars([{ label: '<img onerror=alert(1)>', value: 9, text: '9 分' }, student(2, 5), student(3, 4), student(4, 3)])]
    })
    expect(h).not.toContain('<img onerror')
    expect(h).toContain('&lt;img onerror=alert(1)&gt;')
  })
})

describe('3A · 对比版式：两侧并排 + 差值高亮', () => {
  const cmp = (extraRows = [], delta = '24安全1班 比 24材料1班 平均分高 1.2 分') => bars([
    { label: '24安全1班', value: 80, text: '80 分' },
    { label: '24材料1班', value: 78.8, text: '78.8 分' },
    ...extraRows
  ], { delta })

  it('两侧各摆一个大数字，箭头指高的一边，差值那句逐字带过来', () => {
    const h = buildHtmlReport({ authority: 'x', shapeMode: 'compare', cards: [cmp()] })
    expect(h).toContain('class="cmp"')
    expect(h).toContain('class="cmp-side is-top"')
    expect(h).toContain('<span class="cmp-value">80 分</span>')
    expect(h).toContain('<span class="cmp-value">78.8 分</span>')
    expect(h).toContain('<div class="cmp-mid">↑</div>')
    expect(h).toContain('<div class="cmp-delta">24安全1班 比 24材料1班 平均分高 1.2 分</div>')
  })

  it('右边大时箭头朝下，而且"高的一边"这个高亮跟着换到右边', () => {
    const card = bars([
      { label: '本月', value: 3, text: '3 条' },
      { label: '上个月', value: 5, text: '5 条' }
    ], { delta: '本月 比 上个月 少 2 条' })
    const h = buildHtmlReport({ authority: 'x', shapeMode: 'compare', cards: [card] })
    expect(h).toContain('<div class="cmp-mid">↓</div>')
    // 高亮必须落在"5 条"那一侧：原来只按左右写死，会高亮错边
    expect(h).toMatch(/class="cmp-side is-top"[\s\S]*?5 条/)
  })

  it('两侧相等时不画箭头，也不硬说谁高谁低', () => {
    const card = bars([
      { label: 'A', value: 5, text: '5 条' },
      { label: 'B', value: 5, text: '5 条' }
    ], { delta: '两边的记录条数相同' })
    const h = buildHtmlReport({ authority: 'x', shapeMode: 'compare', cards: [card] })
    expect(h).toContain('<div class="cmp-mid">=</div>')
    expect(h).not.toContain('class="cmp-side is-top"')
  })

  it('只有两侧时**不再画一遍表格**（同一批数字上下摆两遍像忘了删草稿）', () => {
    const h = buildHtmlReport({ authority: 'x', shapeMode: 'compare', cards: [cmp()] })
    expect(h).not.toContain('class="tbl')
  })

  it('真的有三侧时才给明细表', () => {
    const h = buildHtmlReport({
      authority: 'x', shapeMode: 'compare',
      cards: [cmp([{ label: '24电子1班', value: 70, text: '70 分' }])]
    })
    expect(h).toContain('class="tbl')
    expect(h).toContain('<td>24电子1班</td><td>70 分</td>')
  })
})

describe('3A · 分布版式：比例条 + 分类明细', () => {
  const groups = [student(1, 40), student(2, 30), student(3, 20)]
  const card = (rows) => ({ kind: 'bars', title: '按科目分组', unit: '条', rows })

  it('少分类摆成一排大数字，横条照旧画（条形宽度就是占比）', () => {
    const h = buildHtmlReport({ authority: 'x', shapeMode: 'group', cards: [card(groups)] })
    expect(h).toContain('class="bar-row"')
    expect(h).toContain('class="metrics"')
    expect(h).toContain('<span class="metric-value">40 分</span>')
    expect(h).toContain('分类明细')
    expect(h).not.toContain('class="tbl')
  })

  it('分类多了退回表格 —— 十几张大卡片排下来反而看不出分布', () => {
    const many = Array.from({ length: 7 }, (_, i) => student(i + 1, 40 - i))
    const h = buildHtmlReport({ authority: 'x', shapeMode: 'group', cards: [card(many)] })
    expect(h).toContain('class="tbl')
    expect(h).toContain('<td>学生7</td><td>34 分</td>')
    expect(h).not.toContain('class="metric-value"')
  })
})

describe('3A · 时间线版式：折线 + 峰谷标注 + 阶段明细', () => {
  const points = [
    { label: '2026-07', value: 1, text: '1 次' },
    { label: '2026-08', value: 5, text: '5 次' },
    { label: '2026-09', value: 0, text: '0 次' },
    { label: '2026-10', value: 3, text: '3 次' }
  ]
  const h = () => buildHtmlReport({
    authority: '近 4 个月的趋势：共 9 次',
    shapeMode: 'trend',
    cards: [{ kind: 'trend', title: '谈话趋势', unit: '次', points }]
  })

  it('折线还在，并且把峰谷的数值写在图上（纸上没有鼠标悬停）', () => {
    const out = h()
    expect(out).toContain('class="trend-svg"')
    expect(out).toContain('class="peak-valley"')
    // 峰值 5 次、谷值 0 次各标一处；两处都逐字来自 points 的 text
    expect(out).toContain('>5 次</text>')
    expect(out).toContain('>0 次</text>')
  })

  it('阶段明细把每个月的数值明写出来，与 points 同一个字符串', () => {
    const out = h()
    expect(out).toContain('class="timeline"')
    for (const p of points) expect(out).toContain(`<span class="tl-text">${p.text}</span>`)
    expect(out).not.toContain('undefined')
  })

  it('点太少（两点之间没有"峰"）或一条平线时不标注，免得图上全是字', () => {
    const flat = buildHtmlReport({
      authority: 'x', shapeMode: 'trend',
      cards: [{ kind: 'trend', title: 't', unit: '次', points: [
        { label: '2026-09', value: 2, text: '2 次' },
        { label: '2026-10', value: 2, text: '2 次' }
      ] }]
    })
    expect(flat).not.toContain('class="peak-valley"')
    // 但阶段明细照给
    expect(flat).toContain('<span class="tl-text">2 次</span>')
  })
})

describe('3A · 空态与保底', () => {
  it('抽到了版式但那边什么都没有 → 说清为什么 + 给一个具体的下一步', () => {
    const h = buildHtmlReport({ authority: '按学生的加权平均分排名：\n没有算得出这个指标的记录，排不了名', shapeMode: 'rank', cards: [] })
    expect(h).toContain('class="card card--empty"')
    expect(h).toContain('排不出名次')
    expect(h).toContain('按班级分组')       // 建议得具体到"换成哪个问法"
    expect(h).not.toContain('暂无数据')
  })

  it('四种版式的空态各有各的说法，不共用一句万金油', () => {
    const hints = REPORT_SHAPES.map(s => {
      const h = buildHtmlReport({ authority: 'x', shapeMode: { ranking: 'rank', timeline: 'trend', compare: 'compare', distribution: 'group' }[s], cards: [] })
      const m = /<p class="empty-tip">([^<]*)<\/p>/.exec(h)
      return m && m[1]
    })
    expect(hints.every(Boolean)).toBe(true)
    expect(new Set(hints).size).toBe(REPORT_SHAPES.length)
  })

  it('纯文字的长回答（没有形态）不扣一张"没有数据"的卡', () => {
    const h = buildHtmlReport({ authority: '一\n二\n三\n四\n五\n六' })
    expect(h).not.toContain('class="card card--empty"')
  })

  it('⚠️ 文本卡片与版式无关，套了版式也照旧画出来（"完整内容见报告页"不能变成假话）', () => {
    const h = buildHtmlReport({
      authority: 'x', shapeMode: 'rank',
      cards: [bars([student(1, 95), student(2, 90)]), { kind: 'text', title: '成绩 · 完整 CSV', text: '姓名,成绩\n张伟,88.5' }]
    })
    expect(h).toContain('class="csv"')
    expect(h).toContain('张伟,88.5')
  })

  it('⚠️ 认不出的卡片形状要**说出来**，不能静静少一块', () => {
    // 原来末行是 `return renderTrend(...)`：任何陌生形状都被当成趋势卡片，
    // 量不出 points 就返回空串 —— 报告页少了一块而页面上一点迹象都没有
    const h = buildHtmlReport({ authority: 'x', cards: [{ kind: '未来形状', title: '某一块' }] })
    expect(h).toContain('未来形状')
    expect(h).toContain('没能画出来')
    expect(h).toContain('某一块')
  })
})

describe('3A · 四种版式各出一份样例报告，且都不带未解析的模板残渣', () => {
  const sample = (shapeMode, cards) => buildHtmlReport({
    question: '样例',
    authority: '一行\n二行\n三行\n四行\n五行\n六行',
    shapeMode,
    cards
  })

  it('排名 / 对比 / 分布 / 时间线四份都成完整文档，正文一行不少', () => {
    const cases = [
      ['rank', [bars(Array.from({ length: 6 }, (_, i) => student(i + 1, 90 - i)))]],
      ['compare', [bars([{ label: 'A', value: 80, text: '80 分' }, { label: 'B', value: 70, text: '70 分' }], { delta: 'A 比 B 高 10 分' })]],
      ['group', [bars([student(1, 40), student(2, 30)])]],
      ['trend', [{ kind: 'trend', title: 't', unit: '次', points: [
        { label: '2026-08', value: 1, text: '1 次' },
        { label: '2026-09', value: 4, text: '4 次' },
        { label: '2026-10', value: 2, text: '2 次' }
      ] }]]
    ]
    for (const [mode, cards] of cases) {
      const h = sample(mode, cards)
      expect(h.startsWith('<!DOCTYPE html>'), mode).toBe(true)
      expect(h.trim().endsWith('</html>'), mode).toBe(true)
      for (const line of ['一行', '二行', '三行', '四行', '五行', '六行']) expect(h, mode).toContain(line)
      // 模板拼错最典型的痕迹：undefined / NaN / 未闭合的 ${ —— 三种都会画出一页坏字
      expect(h, mode).not.toContain('undefined')
      expect(h, mode).not.toContain('NaN')
      expect(h, mode).not.toContain('${')
    }
  })
})

describe('演示模式：报告页必须与导出一致地打码（第 6 期）', () => {
  const base = {
    authority: '张伟挂科 2 门，李四全部通过。',
    question: '张伟的成绩怎么样',
    cards: [{ kind: 'bars', points: [{ label: '张伟', value: 40 }, { label: '李四', value: 90 }] }]
  }

  it('不传名单时一个字都不动（默认路径不能有副作用）', () => {
    const html = buildHtmlReport(base)
    expect(html).toContain('张伟挂科 2 门')
    // 断言用**说明正文**而不是「演示模式」四个字：后者可能出现在样式类名等地方
    expect(html).not.toContain('已打码')
  })

  it('传了名单：正文 / 原问 / 卡片里的姓名全打掉，数字不动', () => {
    const html = buildHtmlReport({ ...base, demoNames: ['张伟', '李四'] })
    expect(html).not.toContain('张伟')
    expect(html).not.toContain('李四')
    expect(html).toContain('张*挂科 2 门')
    expect(html).toContain('40')   // 打码只动字符串
  })

  it('打了码就在页面上说明（报告是发出去的，收件人得知道这不是原件）', () => {
    const html = buildHtmlReport({ ...base, demoNames: ['张伟'] })
    expect(html).toContain('已打码')
  })
})