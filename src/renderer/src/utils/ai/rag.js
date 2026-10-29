/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * v2.4 · RAG 检索增强（阶段 1.2）
 *
 * 定位：让 AI 助手"真正读过本机数据再回答"，而不是只润色规则算好的文字。
 *
 * 与 agent（runAgent ReAct 循环）的区别：
 *   · agent 是模型**自己决定**调哪个工具 → CPU 上每步一次生成，慢且"想得碎"；
 *   · RAG 是**规则层一次把相关记录捞出来**打包给模型，模型基于真实片段
 *     一次性组织回答 → 快、直接、更像"读库后聊天"。
 *
 * 流程：检索（学生名/班级/栏目命中）→ 打包（分组、限条数、限总长）
 *   → 模型生成（qwen3 思考 + 回答，思考段照旧走 llm:thinking）
 *   → 护栏（检索为空不调模型；回答里的**长数字**必须能在片段中找到，否则判幻觉弃用）。
 *
 * 护栏为什么不拦**一位**数字：回答里"共 3 条""第 2 名"这类序号、语气数字
 * 不属于数据引用，拦它会误伤正常行文。
 *
 * ⚠️ 阈值是**两位**，不是三位（2.4 收紧）。原先定在三位，而真实的数据引用
 * 几乎全是两位数 —— 人数（15 人）、分数（88 分）、百分比（60%）、
 * 学号后段（24 级）、门次（挂 2 门）—— 于是"平均分 88 分""15 人未回访"
 * 这类**编造出来的两位数**完全不受拦截，而它们恰恰最容易骗过读者。
 * 代价是"前 2 条""第 3 名"这种序号也可能被算成数据引用、导致整条回答被弃用；
 * 但弃用的结局是**回退到规则答案**（更严谨的那一份），不是给用户看假数据。
 * 两害相权，宁可多回退几次 —— 详见 MIN_GUARDED_NUMBER_LEN。
 */

import { llmAvailable, llmStatus, llmGenerate } from '../llmClient'
import { assembleAnswer } from './answerDraft'
import { extractStudentName, fuzzyStudentMatch, resolveStudentMatches } from './studentQuery'
import { STUDENT_COLLECTIONS } from '../studentDataHealth'
import { buildPolicyCorpus, buildTokenIndex, searchPolicy } from './policyIndex'
import { demoModeOn, demoNamesOf, maskDeepForDemo, maskStringsForDemo } from '../../ai-core/demoMask'

/**
 * 检索会用到的集合键（与 ToolStore 同族，但 RAG 覆盖面更全 ——
 * 学生关联集合 + 班级相关集合 + 栏目集合都在 store 上平铺）。
 * @typedef {{students?:any[], scores?:any[], attendance?:any[], talks?:any[],
 *   tasks?:any[], psych?:any[], warnhelp?:any[], stay?:any[], leave?:any[],
 *   pcontact?:any[], discipline?:any[], honor?:any[], finance?:any[],
 *   party?:any[], org?:any[], safety?:any[], comp?:any[], meeting?:any[],
 *   dorm?:any[], policy?:any[], alumni?:any[], timetable?:any[], node?:any[]}} RagStore
 */

/** RAG 只在带真实推理能力的档位走（plus Qwen3-4B / strong Qwen3-8B）；旧最小档只润色 */
const RAG_TIERS = new Set(['plus', 'strong'])

/** 每个集合最多塞进上下文几条记录（token 预算：片段是给模型"读"的，不是全文备份） */
const MAX_ROWS_PER_GROUP = 8
/** 全部片段合并后的总长上限（字符），超出按集合优先级截断 */
const MAX_CONTEXT_CHARS = 3200
/** 单条记录渲染时的正文截断 */
const MAX_ROW_CHARS = 90
/**
 * 回答里 ≥ 此长度的数字必须能在片段中溯源（数字白名单护栏）。
 *
 * **2 = 两名及以上**。定在 3 的时候，"平均分 88 分""15 人""缺勤 60%"这类
 * 两位数编造一律放行 —— 而 RAG 回答的全部价值就建立在"数字来自本机片段"上，
 * 一道只在三位数上生效的护栏等于没有护栏（学生数据里三位数反而少）。
 * 收紧的代价（序号被误判 → 整条回答弃用）已在文件头交代：那是回退，不是幻觉。
 */
const MIN_GUARDED_NUMBER_LEN = 2

/** 班级名：从问题里匹配名册中的真实班级（按长度降序，先命中长班名）
 * @param {any} question
 * @param {any} store
 */
function extractClassName(question, store) {
  const q = String(question || '')
  const classes = [...new Set((store.students || []).map((/** @type {any} */ s) => s && s.class).filter(Boolean))]
  const sorted = classes.slice().sort((a, b) => String(b).length - String(a).length)
  for (const c of sorted) {
    if (q.includes(String(c))) return String(c)
  }
  return null
}

/** 记录 → 一行可读文本（日期 + 正文 + 关联人，缺什么不硬凑）
 * @param {any} rec
 */
function rowToLine(rec) {
  const r = rec || {}
  const date = String(r.date || r.startDate || r.time || '').trim()
  const body = String(r.title || r.content || r.notes || r.summary || '').trim()
  const who = String(r.studentName || r.name || '').trim()
  // 结构化小字段（成绩/状态/课程/类别）单列拼装 —— 分数记录没有 title/content，
  // 光靠 body 会渲染成"（张三）"一行，模型读不到 61 分这种关键数据。
  const bits = []
  if (r.course) bits.push(String(r.course))
  if (r.score !== undefined && r.score !== null && r.score !== '') bits.push(`${r.score} 分`)
  if (r.status) bits.push(String(r.status))
  if (r.category) bits.push(String(r.category))
  if (r.level) bits.push(String(r.level))
  const structured = bits.join('，')
  const brief = body.length > MAX_ROW_CHARS ? body.slice(0, MAX_ROW_CHARS) + '…' : body
  const parts = []
  if (date) parts.push(date)
  if (structured) parts.push(structured)
  if (brief) parts.push(brief)
  if (who) parts.push(`（${who}）`)
  return parts.join(' ') || '（无正文）'
}

/** 一个集合的中文名（与 schema COLLECTIONS 的 label 同源，避免两套命名）
 * @param {any} key
 * @param {any} store
 */
function collectionLabel(key, store) {
  const labelMap = {
    students: '学生档案', talks: '谈心谈话', scores: '成绩记录', psych: '心理摸排',
    attendance: '考勤记录', warnhelp: '学业预警', tasks: '工作任务', stay: '校外住宿',
    leave: '假期动向', pcontact: '家长联系', discipline: '记过处分', honor: '评优记录',
    finance: '家庭困难', party: '党团发展', org: '班团组织', safety: '安全事件',
    comp: '科创竞赛', meeting: '主题班会', dorm: '宿舍管理', policy: '制度政策',
    alumni: '毕业生', timetable: '课程表', node: '日程'
  }
  return (/** @type {Record<string, string>} */ (labelMap))[key] || key
}

/** 政策/帮助问题的触发词：窄一点，避免普通问题也塞一段政策进上下文。 */
const POLICY_HINT_WORDS = ['政策', '规定', '办法', '细则', '制度', '申请条件', '办理流程', '需要什么材料', '评选', '依据']

/** 索引按 policy 数组引用缓存：政策库变了（数组被替换）才重建。 */
let _policyIndexCache = { key: /** @type {any} */ (null), corpus: /** @type {any[]} */ ([]), index: /** @type {any} */ (null) }

/**
 * 政策/帮助检索（OS-1）：把以前只在评测里跑的 policyIndex 真正接进生产 RAG。
 * @param {any} store
 * @param {string} question
 */
function policyHitsFor(store, question) {
  if (!POLICY_HINT_WORDS.some((w) => question.includes(w))) return []
  const policy = Array.isArray(store?.policy) ? store.policy : []
  if (!policy.length) return []
  if (_policyIndexCache.key !== policy) {
    const corpus = buildPolicyCorpus(store)
    _policyIndexCache = { key: policy, corpus, index: buildTokenIndex(corpus) }
  }
  return searchPolicy(_policyIndexCache.corpus, _policyIndexCache.index, question, 3)
}

/**
 * ① 检索（1.2.1）：从问题里抓学生名 / 班级 / 栏目，把相关记录分组捞出来。
 *
 * @param {string} question 用户原话
 * @param {any} [store] 应用 store（students / 各记录集合）
 * @returns {{groups:Array<{collection:string,label:string,rows:any[]}>, names:string[],
 *   className:string|null, touched:string[]}|null}
 *   一个都没命中 → null（调用方不调模型，原路径兜底）
 */
export function retrieveRelevant(question, store) {
  const q = String(question || '').trim()
  if (!q) return null
  const st = store || {}

  // 学生：全名 / 姓氏模糊 → 名册解析
  const students = st.students || []
  /** @type {any[]} */
  let names = []
  let studentMatch = extractStudentName(q, students)
  if (!studentMatch) studentMatch = fuzzyStudentMatch(q, students)
  if (studentMatch) {
    names = resolveStudentMatches(studentMatch, st).map(s => String(s.name || '')).filter(Boolean)
  }
  const className = extractClassName(q, st)

  // 栏目意图：关键词命中集合（按已知集合的中文词表）
  const intentWords = {
    talks: ['谈话', '谈心', '回访'], scores: ['成绩', '分数', '绩点', '挂科'],
    psych: ['心理', '摸排', '状态'], attendance: ['考勤', '缺勤', '迟到', '请假'],
    warnhelp: ['预警'], stay: ['住宿', '租房'], leave: ['假期', '动向', '离校'],
    pcontact: ['家长'], discipline: ['处分', '违纪'], honor: ['评优', '获奖', '奖学金'],
    finance: ['困难', '补助', '资助'], party: ['党员', '入党', '党团'], safety: ['安全'],
    comp: ['竞赛', '科创'], meeting: ['班会'], dorm: ['宿舍']
  }
  const touched = Object.keys(intentWords).filter((/** @type {any} */ k) => (/** @type {Record<string, string[]>} */ (intentWords))[k].some((/** @type {any} */ w) => q.includes(w)))

  const groups = []
  const seen = new Set()

  // ① 学生命中：捞该生在各关联集合的记录（同生多集合，是"这学生最近怎么样"的正解）
  if (names.length) {
    for (const c of STUDENT_COLLECTIONS) {
      const rows = (st[c.key] || []).filter((/** @type {any} */ r) =>
        names.includes(String(r.studentName || r.name || '')))
      if (!rows.length) continue
      groups.push({ collection: c.key, label: collectionLabel(c.key, st), rows: rows.slice(0, MAX_ROWS_PER_GROUP) })
      seen.add(c.key)
    }
  }

  // ② 班级命中：捞班级在考勤/成绩/谈话等集合的记录
  if (className) {
    const classCollections = ['attendance', 'scores', 'talks', 'psych', 'warnhelp']
    for (const key of classCollections) {
      if (seen.has(key)) continue
      const rows = (st[key] || []).filter((/** @type {any} */ r) =>
        String(r.class || r.className || '') === className)
      if (!rows.length) continue
      groups.push({ collection: key, label: collectionLabel(key, st), rows: rows.slice(0, MAX_ROWS_PER_GROUP) })
      seen.add(key)
    }
  }

  // ③ 栏目命中（无学生无班级）：该集合最近几条
  if (!names.length && !className) {
    for (const key of touched) {
      if (seen.has(key)) continue
      const rows = (st[key] || []).slice(-MAX_ROWS_PER_GROUP)
      if (!rows.length) continue
      groups.push({ collection: key, label: collectionLabel(key, st), rows })
      seen.add(key)
    }
  }

  // ④ 兜底：有名有姓但没捞到任何记录 → 也给出学生档案本身（"张三"至少可答档案信息）
  if (!groups.length && names.length) {
    const rows = (st.students || []).filter((/** @type {any} */ s) => names.includes(String(s.name || '')))
    if (rows.length) {
      groups.push({ collection: 'students', label: '学生档案', rows: rows.slice(0, MAX_ROWS_PER_GROUP) })
    }
  }

  // ⑤ 政策/帮助命中：只在问题带政策类措辞时追加，避免普通问题被政策条文淹没。
  const policyHits = policyHitsFor(st, q)
  if (policyHits.length) {
    groups.push({
      collection: 'policy',
      label: '制度与帮助',
      rows: policyHits.map((/** @type {any} */ h) => ({ id: h.id, title: h.title, content: h.text }))
    })
  }

  // G-7：演示模式下，进入 prompt 之前先脱敏 —— 不能只在显示层打码。
  // 记录类整棵按字段名打码（姓名/电话/身份证/内容），政策文本只做姓名替换。
  const demoOn = demoModeOn(st.settings)
  const demoNames = demoOn ? demoNamesOf(st) : []
  const finalGroups = demoOn
    ? groups.map((g) => ({
        ...g,
        rows: g.rows.map((/** @type {any} */ r) => (
          g.collection === 'policy'
            ? maskStringsForDemo(r, demoNames)
            : maskStringsForDemo(maskDeepForDemo(r), demoNames)
        ))
      }))
    : groups

  return finalGroups.length ? { groups: finalGroups, names, className, touched } : null
}

/**
 * ② 打包（1.2.2）：分组片段 → 模型可见的上下文文本。
 * 组内按条渲染、跨组按优先级截断到 MAX_CONTEXT_CHARS。
 *
 * @param {Array<{collection:string,label:string,rows:any[]}>} groups
 * @returns {string}
 */
export function buildRagContext(groups) {
  const parts = []
  let total = 0
  for (const g of Array.isArray(groups) ? groups : []) {
    const lines = (g.rows || []).map(rowToLine)
    const head = `【${g.label || g.collection}】${lines.length} 条`
    let block = head + (lines.length ? '\n' + lines.map(l => '- ' + l).join('\n') : '')
    // 已到预算：这组整块放弃（宁可少一组，不截断成半截记录）
    if (total + block.length > MAX_CONTEXT_CHARS && parts.length) break
    parts.push(block)
    total += block.length
  }
  return parts.join('\n\n')
}

/** 从文本里取出所有 ≥ minLen 的阿拉伯数字串
 * @param {any} text
 */
function longNumbers(text, minLen = MIN_GUARDED_NUMBER_LEN) {
  const out = new Set()
  const re = /\d{2,}/g
  let m
  const s = String(text || '')
  while ((m = re.exec(s)) !== null) {
    const n = m[0]
    if (n.length >= minLen) out.add(n)
  }
  return out
}

/**
 * ④ 护栏（1.2.4）：回答里的长数字必须都能在片段里溯源。
 * 校验失败 = 判定模型编了数 → 整体弃用（返回 null，让原路径兜底）。
 *
 * @param {string} answer 模型回答
 * @param {string} context 喂给模型的片段
 * @returns {boolean} 通过 = true
 */
export function guardRagNumbers(answer, context) {
  const asked = longNumbers(answer)
  if (!asked.size) return true
  const provided = longNumbers(context)
  for (const n of asked) {
    if (!provided.has(n)) return false
  }
  return true
}

/**
 * ④ 护栏升级（P3-2-5）：数字溯源 + 姓名溯源。
 * 回答里出现的任何「在册学生姓名」，都必须能在喂给模型的片段（或用户原问）里找到；
 * 提到一个检索片段之外的学生 = 判定模型编了对象 → 整体弃用。
 *
 * @param {string} answer 模型回答
 * @param {string} context 喂给模型的片段
 * @param {string[]} knownNames 全库在册学生姓名
 * @param {string} [question] 用户原问（其自身提到的姓名也算合法）
 * @returns {boolean} 通过 = true
 */
export function guardRagClaims(answer, context, knownNames = [], question = '') {
  if (!guardRagNumbers(answer, context)) return false
  const hay = `${context}\n${question || ''}`
  for (const name of (Array.isArray(knownNames) ? knownNames : []).map(String).filter(Boolean)) {
    if (answer.includes(name) && !hay.includes(name)) return false
  }
  return true
}

/**
 * ③ 生成（1.2.3）：RAG 回答 —— 检索 → 打包 → 模型基于片段回答。
 *
 * @param {string} question
 * @param {string[]} history 近几轮用户提问（指代参考）
 * @param {any} [store]
 * @param {Function|null} [onThinkingStream]
 * @param {Function|null} [onAnswerStream]
 * @returns {Promise<Object|null>} answer（含 thinking）/ 检索为空或护栏不过或档位不足 → null
 */
export async function tryRagAnswer(question, history = [], store, onThinkingStream = null, onAnswerStream = null) {
  // 浏览器模式 / 档位不够：不走 RAG
  if (!llmAvailable()) return null
  try {
    const st = await llmStatus()
    if (!st || !RAG_TIERS.has(String(st.currentTierId || ''))) return null
    if (st.state !== 'ready' && st.state !== 'generating') return null
  } catch (_) {
    return null
  }

  const retrieved = retrieveRelevant(question, store)
  if (!retrieved) return null
  const context = buildRagContext(retrieved.groups)
  // 批次 9：把"这条回答参考了哪几组、各几条"如实带出去 —— 气泡底部展示，
  // 让"本机数据问答"这句话有据可查，而不是一句无法核对的声明。
  const sources = (retrieved.groups || [])
    .map(g => {
      const rows = Array.isArray(g.rows) ? g.rows : []
      return {
        label: String(g.label || g.collection || '记录'),
        count: rows.length,
        // 最多 3 条摘要，让用户能核对"它到底读了哪几条"；rowToLine 只取日期/课程/分数/状态/正文/姓名，
        // 不碰电话、身份证、家庭住址这类敏感字段。
        items: rows.slice(0, 3).map(rowToLine)
      }
    })
    .filter(s => s.count > 0)

  const lines = [
    '以下是你在本机数据里检索到的**真实记录片段**（不是示例，也不是规则预先写好的结论）：',
    '请**直接回答用户的问题**，要求：',
    '1. 只能依据这些片段回答；片段里没有的信息，直接说“这次没查到”，不要编造；',
    '2. 引用到的数字、姓名、班级必须来自片段；',
    '3. 像同事说话：先给结论，再补必要细节；不写大标题、不堆客服腔，通常不超过四句。',
    '',
    context,
    '',
    `用户问题：${question}`
  ]
  const prompt = lines.join('\n')

  let raw
  /** @type {any} */
  let thinking
  let hitLimit
  try {
    const r = await llmGenerate(prompt, {
      mode: 'qa',
      onThinking: (t) => {
        if (!t) return
        thinking = (thinking || '') + t
        if (typeof onThinkingStream === 'function') onThinkingStream(t)
      },
      // 批次 3b：回答段增量实时交给界面（生成中的临时展示，最终仍过数字溯源护栏）
      onChunk: (t) => { if (t && typeof onAnswerStream === 'function') onAnswerStream(t) }
    })
    if (!r || !r.ok || !r.text) return null
    raw = r.text.trim()
    if (r.thinking) thinking = r.thinking
    hitLimit = !!r.hitLimit
  } catch (_) {
    return null
  }
  if (!raw) return null

  // 护栏：数字必须能溯源（编了数就不信这条回答）
  const knownNames = Array.isArray(store?.students) ? store.students.map((/** @type {any} */ s) => s?.name).filter(Boolean) : []
  if (!guardRagClaims(raw, context, knownNames, question)) return null

  return {
    ...assembleAnswer('ragAnswer', '数据问答', {
      lines: raw.split('\n').map(s => s.trim()).filter(Boolean),
      refs: [],
      containsNames: true,
      narratable: false
    }),
    thinking,
    sources,
    // 回答被输出上限掐断（stopReason === 'maxTokens'）：气泡上给「继续写」
    truncated: hitLimit
  }
}
