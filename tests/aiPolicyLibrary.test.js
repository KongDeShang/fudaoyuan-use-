/**
 * AI 检索政策库、答案带出处（批次七 · 7D）。
 *
 * 这一组钉的是「回答里的每一句都能拿原件核对」这件事：
 *   · 要点必须是**原文条款的逐字摘录** —— 改写过一次，出处就不成立了；
 *   · 出处必须是记录里的真字段（哪一年、第几页、第×条），编一个年份等于把
 *     用户核对版本这件事废掉；
 *   · 出处要能点开，而且**点开之后真的落在那一页/那一条上**；
 *   · 三层排序各归各位：政策库 → 人工录入的制度条目 → 空态。
 *     最要命的一条是第二层：空政策库**不能**把「学业预警标准是什么」从
 *     一个正确答案换成一句"没找到文件"。
 *
 * 与 tests/policyLibrary.test.js 分工：那个测 utils/policy.js 的口径
 * （切条款、拼出处、找条号），这个测 AI 层怎么用它们。
 */

import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  detectPolicyTopics, extractPolicyAsk, matchPolicyRecords, collectPoints,
  buildPolicyLibraryAnswer, buildPolicyMissAnswer
} from '../src/renderer/src/utils/ai/policyLibrary'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer'
import { toStoredMessages, loadMessages } from '../src/renderer/src/utils/ai/conversation'
import { makeStore } from './fixtures/aiStore'

const ROOT = path.resolve(__dirname, '..')
const rendererSrc = (p) => fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'src', p), 'utf-8')
const CLS = [{ kind: 'class', value: '计算机2班', raw: '计算机2班', label: '计算机2班' }]

/* ─────────────────── ① 什么时候才插手 ─────────────────── */

describe('政策库 · 什么时候才插手', () => {
  it('主题词 + 一个"问规定"的形状词 → 接手', () => {
    expect(extractPolicyAsk('保研的条件是什么')).not.toBeNull()
    expect(extractPolicyAsk('宿舍管理规定是什么')).not.toBeNull()
    expect(extractPolicyAsk('休学怎么办理')).not.toBeNull()      // 「怎么」后面不是「样」
    expect(extractPolicyAsk('奖学金评定的标准是什么')).not.toBeNull()
  })

  it('光有主题词、没有问规定的形状 → 不插手（"保研"也可能是"保研的有几个"的开头）', () => {
    expect(extractPolicyAsk('保研')).toBeNull()
    expect(extractPolicyAsk('助学金')).toBeNull()
    expect(extractPolicyAsk('奖学金情况')).toBeNull()
  })

  it('统计问句 → 不插手，交给统计意图', () => {
    expect(extractPolicyAsk('保研的有几个')).toBeNull()
    expect(extractPolicyAsk('今年有多少人拿到奖学金')).toBeNull()
    expect(extractPolicyAsk('学业预警的学生有几个')).toBeNull()
  })

  /**
   * 「考勤 / 宿舍 / 请假」既是政策主题词，也是**业务栏目**。
   * `怎么` 一旦放行，「这个月考勤怎么样」就会被这一层接走，回一句
   * "政策库里还没有文件" —— 而它本来是考勤统计答得好好的一个问题，
   * 屏幕上没有任何一处看得出答的是另一件事。
   */
  it('「怎么样」问的是数据的状态，不是规定', () => {
    expect(extractPolicyAsk('这个月考勤怎么样')).toBeNull()
    expect(extractPolicyAsk('成绩和考勤都怎么样')).toBeNull()
    expect(extractPolicyAsk('宿舍情况怎么样')).toBeNull()
    expect(extractPolicyAsk('请假情况怎么样')).toBeNull()
  })

  it('点了班名 + 没有"问规定"的词 → 是查这批学生里谁符合，不是制度条文', () => {
    expect(extractPolicyAsk('计算机2班的奖学金评定办法', { classTokens: CLS })).toBeNull()
    // 带上「是什么」就又是一个制度问句 —— 一个班名挡不住它
    expect(extractPolicyAsk('计算机2班的奖学金评定办法是什么', { classTokens: CLS })).not.toBeNull()
  })

  it('只有"政策"这个形状词、没有政策主题 → 不插手（「就业政策」归就业那摊）', () => {
    expect(extractPolicyAsk('就业政策')).toBeNull()
    expect(extractPolicyAsk('就业落实情况怎么样')).toBeNull()
  })

  it('「预警规则」不被抢 —— 那是预警规则面板的词', () => {
    expect(extractPolicyAsk('预警规则')).toBeNull()
    expect(answerQuestion('预警规则', makeStore()).id).not.toBe('policyLibraryMiss')
  })

  it('主题识别得出是哪一类，并把同义词一起拿去检索', () => {
    expect(detectPolicyTopics('推免生的条件是什么').map(t => t.id)).toEqual(['tuimian'])
    const ask = extractPolicyAsk('推免生的条件是什么')
    // 「保研/推免/推荐免试」说的是一件事：检索词带上整组，少一个就是漏检
    expect(ask.words).toContain('保研')
    expect(ask.words).toContain('推免')
  })
})

/* ─────────────────── ② 三层排序 ─────────────────── */

describe('政策库 · 三层排序：政策库 → 人工录入 → 空态', () => {
  it('① 库里有原文、引得出条文 → 用库里的，带出处', () => {
    const ans = answerQuestion('保研的条件是什么', makeStore())
    expect(ans.id).toBe('policyLibrary')
    expect(ans.refs[0].query.policy).toBe('pol1')
  })

  /**
   * 这一条是整批里最要紧的取舍：政策库是**用户自己传的原件**，所以排在最前；
   * 但人工录入的制度条目（utils/ai/policy.js）必须留在第二层 —— 空政策库要是
   * 把「学业预警标准是什么」从一个权威答案变成"没找到文件"，那是拿好答案换退步。
   */
  it('② 库没讲到、人工录入的制度条目答得出 → 照旧给权威答案', () => {
    const ans = answerQuestion('学业预警标准是什么', makeStore())
    expect(ans.id).toBe('policy-study-warn')
    expect(ans.text).toContain('黄色预警')
    expect(ans.text).not.toContain('政策库里')
  })

  it('③ 两边都答不了 → 空态，且不再掉进毕业去向统计', () => {
    const ans = answerQuestion('保研的条件是什么', makeStore({ policy: [] }))
    expect(ans.id).toBe('policyLibraryMiss')
    expect(ans.plain).toContain('政策库里还没有文件')
    // 那张就业落实率表答的不是"保研条件"，掉进去就是答了另一个问题
    expect(ans.id).not.toBe('graduate')
  })

  it('③ 空态不许交给模型润色 —— 交给它就有机会顺着问句编出一段"根据规定…"', () => {
    const ans = answerQuestion('保研的条件是什么', makeStore({ policy: [] }))
    expect(ans.narratable).toBe(false)
    expect(ans.refs).toEqual([{ label: '去政策库', route: '/policy' }])
  })
})

/* ─────────────────── ③ 答案里每一句都经得起核对 ─────────────────── */

describe('政策库 · 答案里每一句都经得起核对', () => {
  const store = makeStore()
  const ans = answerQuestion('保研的条件是什么', store)

  it('要点是原文条款的**逐字摘录**，一个字都没改写', () => {
    const source = []
    for (const p of store.policy[0].parsed.pages) for (const line of p.text.split('\n')) source.push(line)
    const points = ans.text.split('\n').filter(l => l.startsWith('· ')).map(l => l.slice(2))
    expect(points.length).toBe(5)   // pol1 共 5 条，全部命中「推免」
    for (const p of points) {
      const bare = p.replace(/…+$/, '').replace(/[。；;]+$/, '')
      expect(source.some(s => s.startsWith(bare)), `「${p}」不是原文里的一句话`).toBe(true)
    }
  })

  it('每条要点后面跟着出处：哪一份 · 哪一版 · 第几页 · 第几条', () => {
    expect(ans.text).toContain(
      '来源：《关于做好2026年推荐优秀应届本科毕业生免试攻读研究生工作的通知（2025 年版）》'
      + ' · 校教〔2025〕48号 · 第 1 页 · 第一条')
    // 出处就写在要点下面一行，不是一个悬在末尾的总括
    const lines = ans.text.split('\n')
    expect(lines[lines.indexOf('来源：《关于做好2026年推荐优秀应届本科毕业生免试攻读研究生工作的通知（2025 年版）》 · 校教〔2025〕48号 · 第 1 页 · 第一条') - 1])
      .toContain('· 第一条')
  })

  it('出处可以点：refs 带 policy / policyPage / policyClause 三个 query 键', () => {
    const r = ans.refs[0]
    expect(r.route).toBe('/policy')
    expect(r.query).toEqual({ policy: 'pol1', policyPage: '1', policyClause: '第一条' })
    expect(r.label).toContain('打开《')
  })

  it('条文不许交给模型改写（narratable === false）', () => {
    // 让本地模型去润色法条，就是把条文改成它自己记得的样子，而用户正要拿它当依据
    expect(ans.narratable).toBe(false)
    expect(ans.containsNames).toBe(false)
  })

  it('docx/txt 没有页就不写页码，但条号照写', () => {
    const ans3 = answerQuestion('家庭经济困难学生的认定条件是什么', makeStore())
    expect(ans3.id).toBe('policyLibrary')
    expect(ans3.text).toContain('《关于开展2026年家庭经济困难学生认定工作的通知（2026 年版）》 · 校学〔2026〕12号 · 第一条')
    expect(ans3.text).not.toContain('第 null 页')
    expect(ans3.text).not.toContain('第 0 页')
  })

  it('库里没有可用正文时，绝不拿摘要顶上（摘要不是原文，链到它当出处就是假的）', () => {
    const rec = { id: 'sum1', title: '保研工作通知', status: '现行', summary: '保研的条件是……' }
    expect(buildPolicyLibraryAnswer('保研的条件是什么', { policy: [rec] })).toBeNull()
  })
})

/* ─────────── ③a 归档进来的那条：出处前面多一截（批次八 · 10d）─────────── */

/**
 * 从信息采集归档进来的记录，比手工导入的多带一层信息：**它是从哪个源的哪个页面来的**。
 * 用户看到一句条文，第一个问题是"这谁说的" —— 对归档件来说，答案是
 * 「校教务处公告 2026-10-04」，不是一个孤零零的文件名。
 *
 * 这一组要钉死的是两个**容易混掉的字段**：
 *   · 出处里的日期取记录自己的 `date`（发布日期），**不是** `source.fetchedAt`
 *     （我们什么时候去抓过这一页）。后者拿去核对原件，日期会对不上；
 *   · 「原文」那一行取 `sourceUrl`（详情里显示、用户能改的那个字段），
 *     **不是** `source.url`（采集历史）。学校换了域名、用户把 sourceUrl 改过之后，
 *     引出来的必须是他改后的那个地址。
 */
describe('政策库 · 归档进来的那条：出处前面多一截', () => {
  const archived = (o = {}) => ({
    id: 'fa1',
    title: '关于评选优秀学生干部的通知',
    docNo: '校学〔2026〕33号',
    date: '2026-10-04',
    status: '现行',
    // 用户能改的原文地址（学校换域名后他改的就是这里）
    sourceUrl: 'https://xsc.example.edu.cn/info/1024/1001.htm',
    source: {
      site: '校教务处公告',
      // 采集时用的**列表页**，不是这一条的详情页 —— 它不该出现在答案里
      url: 'https://jwc.example.edu.cn/list/1024.htm',
      fetchedAt: '2026-10-05T02:00:00.000Z'
    },
    parsed: { kind: 'pdf', pages: [
      { n: 1, text: '第一条 优秀学生干部的评选对象为在校本科生，上一学年无违纪记录。' }
    ] },
    ...o
  })
  const ask = '优秀学生干部的评选条件是什么'

  it('出处点名"从哪个源来的 + 哪一天发的"，后面才是文件名 · 文号 · 页码 · 条号', () => {
    const ans = answerQuestion(ask, makeStore({ policy: [archived()] }))
    expect(ans.id).toBe('policyLibrary')
    expect(ans.text).toContain(
      '来源：校教务处公告 2026-10-04 · 《关于评选优秀学生干部的通知（2026 年版）》 · 校学〔2026〕33号 · 第 1 页 · 第一条')
  })

  it('原文地址单起一行 —— 那一行是要被复制去核对原件的，不塞进书名号文号中间', () => {
    const ans = answerQuestion(ask, makeStore({ policy: [archived()] }))
    const lines = ans.text.split('\n')
    expect(lines).toContain('原文：https://xsc.example.edu.cn/info/1024/1001.htm')
    // 紧跟在对应那条「来源：」的下一行，不是堆在答案末尾
    const i = lines.findIndex(l => l.startsWith('来源：校教务处公告'))
    expect(lines[i + 1]).toBe('原文：https://xsc.example.edu.cn/info/1024/1001.htm')
  })

  it('出处里的日期是发布日期，不是我们抓取的时间', () => {
    const ans = answerQuestion(ask, makeStore({ policy: [archived()] }))
    expect(ans.text).toContain('2026-10-04')
    // fetchedAt 是"我们什么时候去抓的"，出现在出处里就是报错了日期
    expect(ans.text).not.toContain('2026-10-05')
    expect(ans.text).not.toContain('T02:00:00')
  })

  it('不给采集用的列表页地址 —— source.url 是机器记的采集历史，不是原文', () => {
    const ans = answerQuestion(ask, makeStore({ policy: [archived()] }))
    expect(ans.text).not.toContain('jwc.example.edu.cn/list/1024.htm')
  })

  it('没有发布日期时只剩站点名，不留下一个孤零零的空格或「 · 」', () => {
    const ans = answerQuestion(ask, makeStore({ policy: [archived({ date: '' })] }))
    // 年份这一截照旧由 policyYear 从文号里认（校学〔2026〕33号）——与有没有 source 无关
    expect(ans.text).toContain('来源：校教务处公告 · 《关于评选优秀学生干部的通知（2026 年版）》')
    expect(ans.text).not.toContain('来源：校教务处公告  ')
  })

  it('source 里没有站点名（只记了 url）时不留个空的出处前缀', () => {
    const ans = answerQuestion(ask, makeStore({
      policy: [archived({ source: { url: 'https://x/1.htm', fetchedAt: '2026-10-05T02:00:00.000Z' } })]
    }))
    expect(ans.text).toContain('来源：《关于评选优秀学生干部的通知（2026 年版）》')
    expect(ans.text).not.toContain('来源： · ')
  })

  it('手工导入的记录（没有 source）一字不变 —— 老记录的答案不许因为这批改动挪位', () => {
    const ans = answerQuestion('保研的条件是什么', makeStore())
    expect(ans.text).toContain('来源：《关于做好2026年推荐优秀应届本科毕业生免试攻读研究生工作的通知（2025 年版）》 · 校教〔2025〕48号 · 第 1 页 · 第一条')
    expect(ans.text).not.toContain('来源： ·')
    expect(ans.text).not.toContain('原文：')
  })

  it('sourceUrl 不是 http(s)（用户填错/粘贴了 javascript:）时不出现「原文」这一行', () => {
    const ans = answerQuestion(ask, makeStore({ policy: [archived({ sourceUrl: 'javascript:alert(1)' })] }))
    expect(ans.id).toBe('policyLibrary')       // 记录照旧能引，只是没有可点的原文
    expect(ans.text).not.toContain('原文：')
    expect(ans.text).not.toContain('javascript:')
  })
})

/* ─────────────── ③b 只在标题上沾边的那几份 ─────────────── */

/**
 * 两个都是渲染层探针逼出来的口径：
 *   · 「找到几份」不能报出比下面列出来的出处更多的份数（报 2 份只列 1 份，用户
 *     没法知道少的那一个是谁）；
 *   · 但那份沾边的文件也不能就此消失 —— 它多半是扫描件，用户该知道它在那儿、
 *     该去点什么按钮。
 */
describe('政策库 · 只在标题上沾边的那几份', () => {
  const withBody = {
    id: 'b1', title: '资助管理办法', date: '2026-03-01', status: '现行',
    parsed: { kind: 'pdf', pages: [{ n: 1, text: '第一条 资助标准为每生每年 3300 元。' }] }
  }
  // 扫描件：正文一个字都没提出来，只有标题
  const scanOnly = {
    id: 's1', title: '关于开展学生资助工作情况检查的通知', date: '2026-01-01', status: '现行'
  }

  it('份数只数得出条文的那几份 —— 不报一个下面看不到的份数', () => {
    const ans = answerQuestion('资助的标准是什么', makeStore({ policy: [withBody, scanOnly] }))
    expect(ans.text).toContain('政策库里找到 1 份讲「资助认定」的文件')
    expect(ans.refs.length).toBe(1)
  })

  it('但也说不出"库里没这份文件" —— 单独说一句，并指出去哪儿补正文', () => {
    const ans = answerQuestion('资助的标准是什么', makeStore({ policy: [withBody, scanOnly] }))
    expect(ans.text).toContain('另有《关于开展学生资助工作情况检查的通知》只在标题那类信息里讲到「资助认定」')
    expect(ans.text).toContain('现在提取')
    expect(ans.narratable).toBe(false)
  })

  it('这种文件超过三份就报个数，不把标题都铺出来', () => {
    const many = [1, 2, 3, 4].map(i => ({
      id: 's' + i, title: `学生资助工作通知（${i}）`, date: `2026-0${i}-01`, status: '现行'
    }))
    const ans = answerQuestion('资助的标准是什么', makeStore({ policy: [withBody, ...many] }))
    expect(ans.text).toMatch(/等 4 份文件/)
    expect(ans.text).toContain('政策库里找到 1 份讲「资助认定」的文件')
  })
})

/* ─────────────────── ④ 版本 ─────────────────── */

describe('政策库 · 同一份文件的多个版本', () => {
  const current = {
    id: 'v2', title: '本科生奖学金评定办法', date: '2025-03-01', status: '现行',
    parsed: { kind: 'pdf', pages: [{ n: 1, text: '第一条 奖学金按学年评定。' }] }
  }
  const old = {
    id: 'v1', title: '本科生奖学金评定办法', date: '2019-03-01', status: '已废止',
    parsed: { kind: 'pdf', pages: [{ n: 1, text: '第一条 奖学金每学期评定一次。' }] }
  }

  it('标着「现行」的那一版优先，旧版不引 —— 并说明为什么不引', () => {
    const ans = answerQuestion('奖学金评定的标准是什么', makeStore({ policy: [current, old] }))
    expect(ans.id).toBe('policyLibrary')
    expect(ans.text).toContain('奖学金按学年评定')
    expect(ans.text).not.toContain('每学期评定一次')
    expect(ans.text).toContain('旧版本没引')
    expect(ans.refs.map(r => r.query.policy)).toEqual(['v2'])
  })

  it('标了现行、但那一版正文里引不出条文 → 退回能引出版本，并如实说引到的是废止件', () => {
    const blankCurrent = { id: 'v3', title: '本科生奖学金评定办法', date: '2026-03-01', status: '现行' }
    const ans = answerQuestion('奖学金评定的标准是什么', makeStore({ policy: [blankCurrent, old] }))
    expect(ans.id).toBe('policyLibrary')
    expect(ans.text).toContain('每学期评定一次')
    expect(ans.text).toContain('已废止')
    expect(ans.text).toContain('《本科生奖学金评定办法》')
  })

  it('全组都没标「现行」时照引，但要挂一句提醒（哪一版作数程序不替用户定）', () => {
    const noMark = { ...old, id: 'v4', status: '' }
    const ans = answerQuestion('奖学金评定的标准是什么', makeStore({ policy: [noMark] }))
    expect(ans.id).toBe('policyLibrary')
    // 未标注 ≠ 已废止：这一条不该被当成废止件警告，也不该被静默丢掉
    expect(ans.text).not.toContain('已废止')
    expect(ans.refs[0].query.policy).toBe('v4')
  })
})

/* ─────────────────── ⑤ 截断必须说出来 ─────────────────── */

describe('政策库 · 列不完的要说清列了几条', () => {
  const many = {
    id: 'm1', title: '奖学金评定实施细则', date: '2025-01-01', status: '现行',
    parsed: { kind: 'pdf', pages: [{
      n: 1,
      text: Array.from({ length: 6 }, (_, i) => `第${i + 1}条 奖学金相关条款第${i + 1}项`).join('\n')
    }] }
  }

  it('超过 5 条 → 说还差多少条', () => {
    const ans = answerQuestion('奖学金评定的标准是什么', makeStore({ policy: [many] }))
    expect(ans.text).toContain('（共找到 6 条相关条款，这里列前 5 条）')
    expect(ans.refs.length).toBe(5)
  })

  it('一条要点超过 300 字 → 截断并说还差多少字', () => {
    const long = {
      id: 'L1', title: '奖学金评定长文', date: '2025-01-01', status: '现行',
      parsed: { kind: 'pdf', pages: [{ n: 1, text: '第一条 奖学金' + '内容'.repeat(200) }] }
    }
    const ans = answerQuestion('奖学金评定的标准是什么', makeStore({ policy: [long] }))
    expect(ans.text).toMatch(/这一条还有 \d+ 字没显示/)
    expect(ans.text.split('\n').some(l => l.startsWith('· ') && l.endsWith('……'))).toBe(true)
  })

  it('要点按"记录顺序 → 条号顺序"摊平，不按分数排（分数最高的一条排最前会读成一份被打乱的公文）', () => {
    const hits = matchPolicyRecords([many], ['奖学金'])
    const { points, total } = collectPoints(hits)
    expect(total).toBe(6)
    expect(points.map(p => p.label)).toEqual(['第1条', '第2条', '第3条', '第4条', '第5条'])
  })
})

/* ─────────────────── ⑥ 空态的三种情形分开说 ─────────────────── */

describe('政策库 · 答不了的时候，说清是哪一种答不了', () => {
  it('库里一份都没有 → 让用户传一份', () => {
    const ans = answerQuestion('保研的条件是什么', makeStore({ policy: [] }))
    expect(ans.plain).toContain('把学校发的原件传进政策库')
  })

  it('有沾边的文件、正文里引不出条文 → 多半是附件还没提出正文（扫描件就是这样）', () => {
    const rec = { id: 'x1', title: '关于做好推免工作的通知', date: '2025-01-01', status: '现行' }
    const ans = answerQuestion('保研的条件是什么', makeStore({ policy: [rec] }))
    expect(ans.id).toBe('policyLibraryMiss')
    expect(ans.plain).toContain('《关于做好推免工作的通知》')
    expect(ans.plain).toContain('引不出')
    expect(ans.plain).toContain('现在提取')
  })

  it('库里有文件、但都没讲到这个话题 → 这一份还没传进来', () => {
    const others = makeStore().policy.filter(r => r.id === 'pol3')   // 只讲困难认定
    const ans = answerQuestion('保研的条件是什么', makeStore({ policy: others }))
    expect(ans.id).toBe('policyLibraryMiss')
    expect(ans.plain).toContain('都没有讲到')
    expect(ans.plain).toContain('这份文件还没传进来')
  })

  it('三种情形的下一步各不相同，不许糊成一句"没找到"', () => {
    const empty = buildPolicyMissAnswer('保研的条件是什么', { policy: [] })
    const metaOnly = buildPolicyMissAnswer('保研的条件是什么', { policy: [{ id: 'a', title: '推免通知' }] })
    expect(empty.draft.lines[1]).not.toBe(metaOnly.draft.lines[1])
  })

  it('库里引得出条文时，空态不接手', () => {
    expect(buildPolicyMissAnswer('保研的条件是什么', makeStore())).toBeNull()
  })
})

/* ─────────────────── ⑦ 出处链接要经得住磁盘往返 ─────────────────── */

describe('政策库 · 出处链接经得住磁盘往返', () => {
  const ref = {
    label: '打开《关于做好2026年推荐优秀应届本科毕业生免试攻读研究生工作的通知》第一条',
    route: '/policy',
    query: { policy: 'pol1', policyPage: '1', policyClause: '第一条' }
  }

  it('toStoredMessages 保住三个 query 键', () => {
    const stored = toStoredMessages([{ id: 1, role: 'assistant', content: 'x', refs: [ref] }])
    expect(stored[0].refs[0].query).toEqual({ policy: 'pol1', policyPage: '1', policyClause: '第一条' })
  })

  it('loadMessages 同样保住 —— 这条路读的是别人写过、从没经过 toStoredMessages 的 JSON', () => {
    const { messages } = loadMessages([{ id: 's1', messages: [{ id: 1, role: 'assistant', refs: [ref] }] }])
    expect(messages[0].refs[0].query).toEqual({ policy: 'pol1', policyPage: '1', policyClause: '第一条' })
  })

  it('没登记的 query 键照旧被丢掉（白名单不是摆设）', () => {
    const bad = { ...ref, query: { ...ref.query, evil: 'x' } }
    expect(toStoredMessages([{ id: 1, role: 'assistant', refs: [bad] }])[0].refs[0].query.evil).toBeUndefined()
    expect(loadMessages([{ id: 's', messages: [{ id: 1, role: 'assistant', refs: [bad] }] }])
      .messages[0].refs[0].query.evil).toBeUndefined()
  })

  it('不出示 route 的条目一律丢掉', () => {
    expect(toStoredMessages([{ id: 1, role: 'assistant', refs: [{ label: 'x' }] }])[0].refs).toEqual([])
  })
})

/* ─────────────────── ⑧ 点开出处之后的接线 ─────────────────── */

describe('政策库 · 出处点开之后落在那一页/那一条上', () => {
  it('/policy 消费 query.policy，并按 policyPage / policyClause 定位', () => {
    const s = rendererSrc('views/Policy.vue')
    expect(s).toMatch(/route\.query\.policy/)
    expect(s).toMatch(/route\.query\.policyPage/)
    expect(s).toMatch(/route\.query\.policyClause/)
    expect(s).toMatch(/focus-page/)
    expect(s).toMatch(/focus-clause/)
  })

  it('消费完立刻 replace 清掉 query —— 否则切页回来又弹一次、后退一直弹', () => {
    const s = rendererSrc('views/Policy.vue')
    expect(s).toMatch(/router\.replace\(/)
    expect(s).toMatch(/policy: undefined/)
  })

  it('记录已经不在库里时说一句，不静默什么都不发生', () => {
    const s = rendererSrc('views/Policy.vue')
    expect(s).toMatch(/ElMessage\.warning\(/)
  })

  it('抽屉按页码翻、按条号高亮，定位口径与切分同一份', () => {
    const s = rendererSrc('components/policy/PolicyDetailDrawer.vue')
    expect(s).toMatch(/focusPage: \{ type: Number/)
    expect(s).toMatch(/focusClause: \{ type: String/)
    expect(s).toMatch(/findClauseRange/)
    expect(s).toMatch(/class="pd-hit"/)
    expect(s).toMatch(/scrollIntoView/)
  })

  it('没有条号可定位时也不许乱高亮', () => {
    const store = makeStore()
    const q = '保研的条件是什么'
    const ans = answerQuestion(q, store)
    const clause = ans.refs[0].query.policyClause
    const rec = store.policy.find(r => String(r.id) === 'pol1')
    // 出处里的条号必须真的能在原文里找到 —— 对不上时抽屉里什么都不会高亮
    expect(rec.parsed.pages.some(p => p.text.includes(clause))).toBe(true)
  })
})
