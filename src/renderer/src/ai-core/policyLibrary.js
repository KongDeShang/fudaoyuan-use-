/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * AI 检索政策库、答案带出处（批次七 · 7D）。
 *
 * 这一层回答的是「学校到底是怎么规定的」，答案**全部来自用户自己传进政策库的文件**，
 * 每一条要点后面都跟着一句出处（哪份文件 · 哪一年的版本 · 第几页 · 第×条），
 * 出处可以点开原件的对应页。
 *
 * 10d 起，出处前面还会带上「这份是从哪儿来的」：采集归档进来的记录带着
 * `source.site`（「校教务处公告」）与它自己的发布日期，于是那一行读作
 * 「来源：校教务处公告 2026-10-04 · 《××通知》 · 第 2 页 · 第三条」，
 * 再单起一行给出**原文地址**（记录里的 sourceUrl）。摘录的条文与学校官网上
 * 那一条是不是一回事，用户点开原文就能核对 —— 这是这一层敢把条文摘出来
 * 当依据的全部底气。
 *
 * ── 三道排序：政策库 → 人工录入的制度条目 → 空态 ────────────────────
 *   · 政策库是**这所学校自己的原件**，能引出条文就用它答（带出处、可核对）；
 *   · 库里的七条制度条目（utils/ai/policy.js，人工录入）照旧在库没讲到的时候兜底。
 *     这一条不能反：一个空的政策库若把「学业预警标准是什么」从正确答案变成
 *     「没找到文件」，那是把一个好答案换成了一次退步；
 *   · 两边都答不了，才对**明显在问政策**的问法说空态（「库里没有，去传一份」）。
 *     也不该再让「保研条件」掉进毕业去向统计里 —— 那张落实率表答的不是这个问题。
 *
 * ── 不做的几件事（每一件都是"宁可少答"）──────────────────────────
 *   · 要点是原文条款的**逐字摘录**，所以整份答案 `narratable: false` ——
 *     让本地模型去润色法条，就是把条文改成它自己编的样子，而用户正要拿它当依据。
 *     空态同样不进叙述层：那一句是"我不答"，交给模型就有机会变成一段编出来的规定。
 *   · 条号是**原文里就有的那几个字**（见 utils/policy.js 的 splitClauses），
 *     不是我们编的序号；没有条号的段落，出处里就不写条号。
 *   · 同一标题有多个版本时**只引标了「现行」的那一版**（计划 9b 定的口径）。
 *     标了现行但那一版正文里引不出条文，就退回其它版本，并如实说引到的是旧版。
 *   · 截断必须说出来：要点超过 300 字会截，截了就说还差多少字。
 *   · 「找到几份文件」数的是正文里真能引出条文的那几份，只在标题上沾边的另说一句
 *     （见 buildPolicyLibraryAnswer）—— 报 2 份却只列 1 份的出处，用户没法知道少了谁。
 */

import {
  policyMetaText, normalizedTitle, policyCitation, clauseSegmentsOf,
  policySourceLabel, policyOriginalUrl
} from '../utils/policy'
// 「这句话是在问制度还是在查数据」的判据只有一份，见 ai/policy.js 的注释
import { isQueryLike, ASK_THE_RULE_RE, scopedToCohort } from './policy'
// 同义词层（第 4 期 4b）：主题词表与用户说的话往往不是同一个词 ——
// 用户说「挂科」，而 warn 那一组的词是「学业预警 / 预警标准 / …」，
// 没有这一层，「挂科了怎么办」根本不会被认成在问学业预警的规定。
import { synonymsOf, detectSynonymsOf } from './policySynonyms'

/** 一条要点最多显示多少字。与日志 diff 的 300 同一个量级：再长没人读，
 *  但截了必须说出来（补一句还差多少字），不能让人以为这就是全文。 */
const POINT_MAX = 300
/** 一次最多列几条要点。列不完要说清"共几条、这里前几条"。 */
const POINT_LIMIT = 5

/**
 * 政策主题词表。问句里出现其中**任意一个**词，才算在问这一类政策。
 *
 * 只收**具体的政策主题**，不收「就业」「学生」这类宽泛词：宽泛词会把
 * 「就业落实情况」这种本来答得好好的统计问句也卷进来，而代价是用户收到
 * 一句"库里没有" —— 那不是他问的东西。
 */
const TOPIC_GROUPS = [
  { id: 'tuimian', label: '保研推免', words: ['保研', '推免', '推荐免试', '免试攻读', '推免生'] },
  { id: 'scholarship', label: '奖学金评优', words: ['奖学金', '评奖评优', '评优评奖', '三好学生', '优秀学生', '优秀毕业生', '表彰'] },
  { id: 'aid', label: '资助认定', words: ['助学金', '助学贷款', '勤工助学', '国家励志', '困难认定', '家庭经济困难', '贫困认定', '资助'] },
  { id: 'warn', label: '学业预警', words: ['学业预警', '预警标准', '预警等级', '预警制度', '预警线'] },
  { id: 'discipline', label: '违纪处分', words: ['违纪', '处分', '记过', '作弊', '留校察看', '开除学籍'] },
  { id: 'comp', label: '竞赛加分', words: ['竞赛加分', '科创加分', '加分办法', '第二课堂', '素质拓展'] },
  { id: 'status', label: '学籍异动', words: ['学籍', '转专业', '休学', '复学', '退学'] },
  { id: 'degree', label: '毕业学位', words: ['毕业审核', '学位授予', '毕业条件', '结业', '学位证'] },
  { id: 'attendance', label: '考勤请假', words: ['考勤', '请假', '销假', '旷课', '事假', '病假'] },
  { id: 'dorm', label: '宿舍管理', words: ['宿舍', '校外住宿', '公寓'] },
  { id: 'psych', label: '心理健康', words: ['心理危机', '心理健康', '心理测评', '心理普查'] },
  { id: 'exam', label: '补考重修', words: ['补考', '重修', '免修', '免听', '缓考'] }
]

/**
 * 「在问怎么规定的」特征词。光有主题词还不够：「保研」两个字也可能是
 * 「保研的有几个」的开头，所以必须再带一个问"规定"的形状。
 *
 * 这个词表里每一个都是**要一份规则来当答案**的词（条件/标准/办法…）。
 * 刻意**不收**三类词：
 *   · 「规则」——「预警规则」在别处是一个真实页面（预警规则面板，
 *     DOMAINS.alertpanel），那个词交给它；
 *   · 「等级 / 名额 / 时间 / 加分 / 认定」这类**政策名词**。它们本身只是"话题里
 *     出现了一个词"，不表示在问规定：「加分情况」「认定结果」是想看数据。
 *     收了它们的代价是把一个本来答得好的统计问句换成一句"库里没有"；
 *   · 「怎么样 / 如何样」这种问状态的说法 —— 见下面的 hasRuleShape。
 */
const RULE_SHAPE_WORDS = [
  '条件', '要求', '标准', '流程', '材料', '资格', '办法', '规定', '政策', '制度',
  '细则', '条例', '是什么', '需要什么', '能不能', '可不可以', '什么时候', '依据'
]

/**
 * 这句话有没有"问规定"的形状。
 *
 * 「怎么 / 如何」单独看太弱：「这个月考勤怎么样」「成绩和考勤都怎么样」问的是
 * **数据的状态**，而「怎么申请助学贷款」「休学怎么办理」问的是规定 —— 差别就在
 * 后面那个「样」字上。所以这两个词只在**不带「样」**时才算数。
 *
 * 这一条不是吹毛求疵：TOPIC_GROUPS 里有「考勤 / 宿舍 / 请假」这些**同时也是业务
 * 栏目**的词，`怎么` 一旦放行，「这个月考勤怎么样」就会被这一层抢走，回一句
 * "政策库里还没有文件" —— 而它本来是考勤统计答得好好的一个问题。
 */
/** @param {any} s */
function hasRuleShape(s) {
  if (RULE_SHAPE_WORDS.some(w => s.includes(w))) return true
  return /怎么(?!样)|如何(?!样)/.test(s)
}

/**
 * 一个词的**全部写法**：它自己 + 同义词组里的其它说法（第 4 期 4b）。
 * 不在表里就返回它自己 —— 表只做加法，不改动原有的命中面。
 *
 * 检索用这个（宽）；判定主题用 detectForms（窄，见下）。
 */
/** @param {any} word */
function wordForms(word) {
  const group = synonymsOf(word)
  if (!group) return [word]
  const out = [word]
  for (const w of group) if (w !== word) out.push(w)
  return out
}

/**
 * 判定主题用的写法：只认「确实能互相顶替」的组。
 *
 * 就业/考研/保研这类被标了 detect: false 的组不会参与 —— 否则问「就业政策」
 * 会因为「就业」与「保研」同组而被认成在问推免（这条是跑测试时炸出来的）。
 */
/** @param {any} word */
function detectForms(word) {
  const group = detectSynonymsOf(word)
  if (!group) return [word]
  const out = [word]
  for (const w of group) if (w !== word) out.push(w)
  return out
}

/**
 * 命中哪些政策主题（问句里出现了哪几组词）。
 *
 * 命中判据是「问句里出现了这一组某个词的**任意同义写法**」：搜的仍是那一组词，
 * 只是把用户的口语说法也算进来（挂科 → 学业预警）。`matched` 里**只放这一组自己的词**，
 * 不放同义词 —— 它是给用户看「命中了哪几个主题词」的，不该出现用户没说过的词。
 */
/** @param {any} question */
export function detectPolicyTopics(question) {
  const s = String(question || '')
  const out = []
  for (const g of TOPIC_GROUPS) {
    const matched = []
    const viaSynonym = []
    for (const w of g.words) {
      if (s.includes(w)) { matched.push(w); continue }
      const hit = detectForms(w).find(form => form !== w && s.includes(form))
      if (!hit) continue
      matched.push(w)
      viaSynonym.push(hit)
    }
    if (matched.length) out.push({ id: g.id, label: g.label, matched, viaSynonym })
  }
  return out
}

/**
 * 这句话是不是在问政策。不是就返回 null（这一层完全不插手）。
 *
 * 三道守卫与制度条目共用同一套判据（从 ai/policy.js 取，不重写）：
 *   · 统计词（哪些/几个/多少/名单…）且没有制度词 → 是查数据；
 *   · 点了班名（「计算机2班的困难生」）且没有制度词 → 是查这批学生里谁符合；
 *   · 一个"在问怎么规定"的形状词都没有 → 光一个主题词不成句。
 */
/**
 * @param {any} question
 * @param {any} ctx
 */
export function extractPolicyAsk(question, ctx = {}) {
  const s = String(question || '')
  const topics = detectPolicyTopics(s)
  if (!topics.length) return null
  if (!hasRuleShape(s)) return null
  if (isQueryLike(s) && !ASK_THE_RULE_RE.test(s)) return null
  if (scopedToCohort(s, ctx.classTokens) && !ASK_THE_RULE_RE.test(s)) return null
  // 检索用的词 = 命中那一组的**全部同义词**（保研/推免/推荐免试说的是一件事），
  // 再加上每个词的**同义写法**（第 4 期 4b）：用户问「挂科」，库里那份文件写的是
  // 《学业预警管理办法》—— 只拿组内原词去检索，这份文件一条要点都引不出来。
  /** @type {any[]} */
  const words = []
  for (const t of topics) {
    const g = TOPIC_GROUPS.find(x => x.id === t.id)
    for (const w of (/** @type {any} */ (g)).words) if (!words.includes(w)) words.push(w)
  }
  // 用户用的是**口语说法**（问句里没有组内原词、是通过同义写法命中的）时，
  // 只补这一条的整组写法。刻意**不**对整组做无差别扩张：那会把别的主题的检索词
  // 也带进来（问「学业预警标准」时混进「免修/缓考」，而无关文件恰好写着这些词，
  // 结果从权威制度条目变成引一份无关文件）。
  for (const t of topics) {
    for (const v of (t.viaSynonym || [])) {
      for (const form of wordForms(v)) if (!words.includes(form)) words.push(form)
    }
  }
  return { topics, words }
}

/** 这段文字里出现了几个主题词（命中的是**不同**的词，重复出现不重复计） */
/**
 * @param {any} text
 * @param {any} words
 */
function countWords(text, words) {
  const s = String(text || '')
  let n = 0
  for (const w of words) if (s.includes(w)) n++
  return n
}

/** 状态排序：现行 → 未标注 → 已废止。
 *  未标注夹在中间：它既不是「现行」也不是「已废止」，排在有据可依的现行之后、
 *  明确作废的之前。日期倒序（YYYY-MM-DD 的字典序即时间序），sort 稳定。 */
const STATUS_RANK = { 现行: 0, 已废止: 2 }
/** @param {any} record */
function rankOf(record) {
  const r = (/** @type {Record<string, number>} */ (STATUS_RANK))[String((record && record.status) || '')]
  return r == null ? 1 : r
}
/**
 * @param {any} a
 * @param {any} b
 */
function compareRecords(a, b) {
  return rankOf(a) - rankOf(b) ||
    String((b && b.date) || '').localeCompare(String((a && a.date) || ''))
}

/**
 * 检索：主题词出现在**轻字段**（标题/文号/标签/摘要）或**正文**里都算候选。
 *
 * 返回的每一条都带 `clauses` —— **正文里引得出条文的那几条**（score 是命中的主题词
 * 数）。`clauses` 为空表示这一份只在轻字段上沾边：它确实跟这个话题有关，但一条要点
 * 也拿不出来（多半是附件还没提出正文，扫描件就是这样）。这一种**不能和"库里没这份
 * 文件"混成一句**，所以它照样留在结果里，由 buildPolicyLibraryAnswer 单说一句。
 */
/**
 * @param {any} records
 * @param {any} words
 */
export function matchPolicyRecords(records, words) {
  const hits = []
  for (const record of records || []) {
    if (!record) continue
    const clauses = clauseSegmentsOf(record)
      .map(c => ({ ...c, score: countWords(c.text, words) }))
      .filter(c => c.score > 0)
    const inMeta = countWords(policyMetaText(record), words) > 0
    if (!clauses.length && !inMeta) continue
    hits.push({ record, clauses })
  }
  return hits.sort((a, b) => compareRecords(a.record, b.record))
}

/**
 * 同一标题的多个版本只引「现行」那一版（计划 9b）。
 *
 * 「标了现行」还得**真的能引出条文**才算数：一份标着现行、正文却引不出这条的
 * 版本，对它来说就是答不了 —— 这时退回其它版本，并让引用处如实标出它是旧版。
 *
 * 空标题的记录**各自成组**（与 policy.js 的 groupByTitle 同一条理由）：把一堆「忘了写标题」
 * 的记录并成一组，等于替它们编出一个"同一份文件的多个版本"的关系。
 */
/** @param {any} hits */
export function pickCurrentVersions(hits) {
  const groups = new Map()
  for (const h of hits) {
    const t = normalizedTitle(h.record.title)
    const key = t || `#untitled:${h.record.id}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(h)
  }
  const kept = []
  let dropped = 0
  for (const list of groups.values()) {
    const current = list.filter((/** @type {any} */ h) => h.clauses.length && h.record.status === '现行')
    if (current.length) {
      kept.push(...current)
      dropped += list.length - current.length
    } else {
      kept.push(...list)
    }
  }
  return { kept: kept.sort((a, b) => compareRecords(a.record, b.record)), dropped }
}

/** 每条要点显示成一行字（太长的截断，并把截掉多少说出来） */
/** @param {any} text */
function clipPoint(text) {
  const s = String(text || '').trim()
  if (s.length <= POINT_MAX) return { text: s, rest: 0 }
  return { text: s.slice(0, POINT_MAX) + '……', rest: s.length - POINT_MAX }
}

/**
 * 按"记录顺序 → 条号顺序"摊平要点。
 *
 * 顺序**不按分数排**：分数只用来决定收不收这一条，收进来的按原文顺序读起来
 * 才像在读一份文件。分数最高的排在最前面，读出来的却是一份被打乱的公文。
 */
/** @param {any} hits */
export function collectPoints(hits, limit = POINT_LIMIT) {
  const all = []
  for (const h of hits) for (const c of h.clauses) all.push({ record: h.record, ...c })
  return { points: all.slice(0, limit), total: all.length }
}

/**
 * 政策库答案。库里引不出条文时返回 null（把机会让给制度条目/空态，见文件头）。
 */
/**
 * @param {any} question
 * @param {any} store
 * @param {any} ctx
 */
export function buildPolicyLibraryAnswer(question, store, ctx = {}) {
  const ask = extractPolicyAsk(question, ctx)
  if (!ask) return null
  const records = (store && store.policy) || []
  const hits = matchPolicyRecords(records, ask.words)
  const { kept, dropped } = pickCurrentVersions(hits)
  const { points, total } = collectPoints(kept, POINT_LIMIT)
  if (!points.length) return null

  const label = ask.topics.map(t => t.label).join('、')
  // 「找到几份」数的是**正文里真能引出条文的那几份**：只在标题上沾边的一份既不会
  // 出现在下面的要点里，也不该被算进这个数字 —— 报 2 份却只列 1 份的出处，用户没法
  // 知道少的那个是谁。份数按能引的算，条款条数另有截断那一行管。
  const citable = kept.filter(h => h.clauses.length)
  const lines = []
  lines.push(`政策库里找到 ${citable.length} 份讲「${label}」的文件，下面是要点（条文按原文摘录，一字未改）：`)
  for (const p of points) {
    const { text, rest } = clipPoint(p.text)
    lines.push(`· ${text}`)
    // 出处先点"这份是从哪儿来的"（采集归档进来的记录才有点名的那一截：
    // 「校教务处公告 2026-10-04」），再是"这是哪一份、哪一页、第几条"。
    // 顺序是有讲究的：用户看到一句条文，第一个问题是"这谁说的"，
    // 第二个才是"文件里第几条"。
    const from = policySourceLabel(p.record)
    lines.push(`来源：${from ? `${from} · ` : ''}${policyCitation(p.record, p.page, { year: true, clause: p.label })}`)
    // 原文地址**单独一行**，不塞进上面那句：出处那行已经够长了，而且这一段
    // 是要被复制走的（用户拿去核对原件），混在书名号文号页码中间没法用。
    const original = policyOriginalUrl(p.record)
    if (original) lines.push(`原文：${original}`)
    if (rest) lines.push(`（这一条还有 ${rest} 字没显示，点下面的出处看原件）`)
  }
  // 截断、丢版本、引到废止件 —— 三件事都必须在答案里说出来，不能只体现在数字上
  if (total > points.length) lines.push(`（共找到 ${total} 条相关条款，这里列前 ${points.length} 条）`)
  if (dropped) lines.push('（同一份文件的旧版本没引 —— 上面引的是库里标着「现行」的那一版）')
  // 只在标题/文号那类轻字段上沾边、正文里引不出条文的那几份：它们**确实和这个话题
  // 有关**（多半是扫描件，附件还没提出正文），所以不能装作没这回事 —— 但也不占
  // 要点名额，只在最后说一句，并告诉用户去哪儿补。
  const metaOnly = kept.filter(h => !h.clauses.length)
  if (metaOnly.length) {
    const names = metaOnly.slice(0, 3).map(h => `《${h.record.title || '（无标题）'}》`).join('、')
    const tail = metaOnly.length > 3 ? `等 ${metaOnly.length} 份文件` : ''
    lines.push(`（另有${names}${tail}只在标题那类信息里讲到「${label}」，正文里还引不出条文 —— 多半是扫描件，去它的详情里点「现在提取」或手工补一段）`)
  }
  const repealed = [...new Set(points.filter(p => p.record.status === '已废止')
    .map(p => p.record.title || '（无标题）'))]
  if (repealed.length) {
    lines.push(`⚠ 上面有条款出自标着「已废止」的《${repealed.join('》《')}》，用之前先确认现行版是哪一份`)
  }

  return {
    id: 'policyLibrary',
    title: '政策条文（出处：政策库）',
    draft: {
      lines,
      // 出处可以点开：跳到政策库并打开那一条记录的详情，直接翻到它引用的那一页
      // （没有页码的 docx/txt 就按条号定位到那一条并高亮）。
      refs: points.map(p => ({
        label: `打开《${p.record.title || '（无标题）'}》${p.label || (p.page ? `第 ${p.page} 页` : '')}`,
        route: '/policy',
        query: {
          policy: String(p.record.id),
          ...(p.page ? { policyPage: String(p.page) } : {}),
          ...(p.label ? { policyClause: p.label } : {})
        }
      })),
      // 条文不许改写（见文件头）：本地模型一旦拿到这一份，就有机会把法条改成它记得的样子
      narratable: false,
      containsNames: false
    }
  }
}

/**
 * 空态：明显在问政策，但政策库引不出条文。
 *
 * 三种情形分开说 —— 它们的下一步完全不同：
 *   · 库里还没有文件 → 传一份；
 *   · 库里有沾边的文件、但正文里引不出条文 → 多半是附件还没提出正文（去详情里点「现在提取」）；
 *   · 库里有文件但都没讲到这个话题 → 这一份还没传进来。
 * 说成一句"没找到"就等于把三种不同的事糊成一种，用户不知道该去干哪一件。
 */
/**
 * @param {any} question
 * @param {any} store
 * @param {any} ctx
 */
export function buildPolicyMissAnswer(question, store, ctx = {}) {
  const ask = extractPolicyAsk(question, ctx)
  if (!ask) return null
  const records = (store && store.policy) || []
  const hits = matchPolicyRecords(records, ask.words)
  if (collectPoints(pickCurrentVersions(hits).kept).points.length) return null

  const label = ask.topics.map(t => t.label).join('、')
  const lines = []
  if (!records.length) {
    lines.push(`政策库里还没有文件，我手里没有讲「${label}」的条文 —— 这一条我不敢凭印象答`)
    lines.push('把学校发的原件传进政策库（PDF / Word / 纯文本都行），之后问同样的问题，答案会直接引自原文')
  } else if (hits.length) {
    const titles = hits.slice(0, 3).map(h => `《${h.record.title || '（无标题）'}》`).join('、')
    lines.push(`政策库里有 ${titles}，但正文里引不出讲「${label}」的条文`)
    lines.push('去政策库点开它看一眼：多半是附件还没提出正文（扫描件就是这样），详情里可以「现在提取」或手工补一段')
  } else {
    lines.push(`政策库里的 ${records.length} 份文件都没有讲到「${label}」`)
    lines.push('如果这份文件还没传进来，去政策库传一份；传进来之后再问，答案会直接引自原文')
  }
  return {
    id: 'policyLibraryMiss',
    title: '政策库',
    draft: {
      lines,
      refs: [{ label: '去政策库', route: '/policy' }],
      // 为什么空态也不许进叙述层：这一份的每一句都是"我这儿没有"，交给本地模型
      // 润色，它就有机会顺着问句编出一段"根据规定…"来 —— 恰好是最坏的结果。
      narratable: false,
      containsNames: false
    }
  }
}
