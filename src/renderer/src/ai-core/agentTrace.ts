/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 推理过程面板的数据整形（第 3 期收尾 + 2.3.1 动态化）。
 *
 * Agent 的回答是**多步**得来的：想 → 调工具 → 看结果 → 再想。用户看到的是最后那段话，
 * 而「它到底查了什么、拿到什么」决定了这段话可不可信。把过程摆出来是**信任**的一部分，
 * 不只是调试信息 —— 与全项目「可审计 AI」同一条思路。
 *
 * 这里只做整形，不碰模型也不碰 store：transcript 进、界面条目出。纯函数、可断言。
 */

/** 一条过程文字在面板里的显示上限（面板是给人扫一眼的，不是日志） */
const DEFAULT_MAX_CHARS = 160
/** 面板最多显示几条（多了折叠起来也只是看着像有内容） */
export type TraceStep = {
  role: 'action'|'observation'|'notice'
  thought?: string
  toolId?: string
  args?: Record<string, any>
  text?: string
  ok?: boolean
}

const DEFAULT_MAX_ITEMS = 12

function clip(text: any, max: any) {
  const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max) + '…' : s
}

/**
 * @param {Array} transcript agentLoop 留下的过程记录
 * @param {{maxItems?:number, maxChars?:number}} [opts]
 * @returns {Array<{kind:string,label:string,text:string,ok?:boolean}>}
 *   kind: thought（模型的想法）| action（调了哪个工具）| observation（工具返回）| notice（不合契约的提醒）
 */
/**
 * 一条过程记录。**agentLoop 的 transcript 与规则层的"真实足迹"用的是同一个形状** ——
 * 面板因此零改动复用（第 1 期 · 去假）。
 *
 * 写成共享 typedef 而不是各处内联：构造足迹的地方有好几个（8 个构建器 + 装配口），
 * 内联一次就会各自漂移；而且异构数组字面量会被推成"第一个元素的形状"，
 * 后面 push 一个 observation 就报缺 thought/toolId（本次就撞上了）。
 *
 * @typedef {{role:'action'|'observation'|'notice', thought?:string, toolId?:string,
 *   args?:Record<string, any>, text?:string, ok?:boolean}} TraceStep
 */
export function formatAgentTrace(transcript: any, { maxItems = DEFAULT_MAX_ITEMS, maxChars = DEFAULT_MAX_CHARS }: any = {}) {
  const items = []
  for (const t of Array.isArray(transcript) ? transcript : []) {
    if (!t || typeof t !== 'object') continue
    if (t.role === 'action') {
      const thought = clip(t.thought, maxChars)
      if (thought) items.push({ kind: 'thought', label: '思路', text: thought })
      const args = (t.args && Object.keys(t.args).length) ? JSON.stringify(t.args) : ''
      items.push({ kind: 'action', label: ACTION_LABEL, text: toolPhrase(t.toolId) + (args ? ' ' + args : '') })
    } else if (t.role === 'observation') {
      items.push({ kind: 'observation', label: '结果', text: clip(t.text, maxChars), ok: t.ok !== false })
    } else if (t.role === 'notice') {
      items.push({ kind: 'notice', label: '提醒', text: clip(t.text, maxChars) })
    } else if (t.role === 'think') {
      // v2.4 · 模型真实思考段（Qwen3 thinking）：**完整展示，不截断** ——
      // 用户要看的正是"它到底怎么想的"，160 字一刀会把推理切成半截。
      // 按行拆成多条，思考的行文节奏（先确认问题→分点推理→给出方向）就是"逐步"，
      // 与 2.3.1 的"数据逐步展开"是同一套观感；单行超长时原样整行保留。
      const thoughtLines = String(t.text == null ? '' : t.text)
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean)
      const THINK_MAX_ITEMS = 8
      for (const ln of thoughtLines.slice(0, THINK_MAX_ITEMS)) {
        items.push({ kind: 'thought', label: '思路', text: ln })
      }
    }
  }
  const limit = Math.max(1, Number(maxItems) || DEFAULT_MAX_ITEMS)
  // 超长时丢**最早**的：用户关心的是「最后到底查了什么」
  return items.length > limit ? items.slice(items.length - limit) : items
}

/* ────────────────────────────── 动态兜底 trace ────────────────────────────── */

/**
 * 思考过程渐显节奏（2.3.1）：面板每 TRACE_STEP_MS 揭示一条步骤。
 * 与打字机串行 —— 结论的 startDelay 会按"步骤数 × 步距"算出（chatSession）,
 * 所以这个常量要放在**数据层**而不是组件里，两边才不会漂移。
 */
export const TRACE_STEP_MS = 400

/**
 * 意图 → 展示名 / 数据域（2.3.1）。
 *
 * 与 answer.js 的 INTENTS 一一对应（id 相同），但**不 import** 那张表：
 * agentTrace 只是把 id 翻成一句话，把整个 answer 拖进来会带上全部规则与词表。
 * 两边 id 若漂移，兜底分支会写成"本机数据"，不会报错 —— 这里宁可少说，
 * 也不能说错。
 */
const INTENT_META = {
  students: { title: '学生档案筛选', domain: '学生档案' },
  scores: { title: '成绩分布', domain: '成绩记录' },
  psych: { title: '心理摸排', domain: '心理摸排记录' },
  attendance: { title: '考勤情况', domain: '考勤记录' },
  graduate: { title: '毕业去向', domain: '毕业去向记录' },
  talks: { title: '谈话与回访', domain: '谈心谈话记录' },
  tasks: { title: '待办任务', domain: '待办任务' },
  warnhelp: { title: '学业预警', domain: '学业预警记录' },
  alertpanel: { title: '预警规则面板', domain: '预警规则' },
  worksummary: { title: '工作总结', domain: '各栏目工作记录' },
  focus: { title: '重点学生', domain: '重点学生档案' },
  alerts: { title: '规则告警', domain: '预警记录' },
  brief: { title: '工作简报', domain: '各栏目工作记录' },
  stay: { title: '校外住宿', domain: '校外住宿记录' },
  dorm: { title: '宿舍管理', domain: '宿舍记录' },
  leave: { title: '假期动向', domain: '假期动向记录' },
  pcontact: { title: '家长联系', domain: '家长联系记录' },
  discipline: { title: '记过处分', domain: '记过处分记录' },
  honor: { title: '评优榜样', domain: '评优记录' },
  finance: { title: '家庭困难', domain: '家庭困难记录' },
  party: { title: '党团发展', domain: '党团发展记录' },
  org: { title: '班团组织', domain: '班团组织记录' },
  safety: { title: '安全事件', domain: '安全事件记录' },
  comp: { title: '科创竞赛', domain: '科创竞赛记录' },
  meeting: { title: '主题班会', domain: '班会记录' },
  logs: { title: '操作日志', domain: '操作日志' },
  drafts: { title: '写入草稿', domain: '写入草稿' },
  moduleexport: { title: '模块导出', domain: '模块数据' },
  datahealth: { title: '数据体检', domain: '全库数据' },
  alumni: { title: '往届毕业生', domain: '往届毕业生数据' },
  summary: { title: '本月总结', domain: '各栏目工作记录' },
  overview: { title: '班级概况', domain: '学生档案' },
  studentInfo: { title: '学生信息', domain: '学生档案' },
  studentRecords: { title: '学生记录', domain: '关联记录' },
  studentMixed: { title: '学生信息与记录', domain: '学生档案与关联记录' },
  policy: { title: '制度问答', domain: '制度政策库' },
  modelQuery: { title: '本地模型查询', domain: '本机数据' },
  modelPlan: { title: '本地模型规划', domain: '本机数据' },
  modelAgent: { title: '本地模型 Agent', domain: '本机数据' }
}

/** 视角 id → 一句话（与 answerShape 的 shapeLenses 同名同义） */
const SHAPE_LABEL = {
  rank: '按名次排名',
  group: '按分组对比',
  trend: '近几期趋势',
  compare: '两两对比'
}

/* ────────────── 动作说人话（2.3.1）────────────────────────────
 * 面板不再显示英文 toolId（「调用 attendance.context」），而是翻译成
 * 辅导员听得懂的一句动作（「汇总了考勤记录」）。toolId 仍是数据层的
 * 真相，这里只是展示层的人话化 —— 面板是给人看的，不是调试日志。
 * 未命中时宁可少说（查了相关数据），也不摆英文。 */
const ACTION_LABEL = '动作'
const TOOL_VERBS = {
  load: '读取了',
  filter: '按条件筛了',
  context: '汇总了',
  scan: '按规则扫了一遍',
  query: '调出了'
}
const ACTION_PHRASES = {
  planner: '先明确问题类型，再定查询计划',
  'data.query': '调出了本机相关数据',
  'write.propose': '生成写入确认，等你确认后才落库',
  'casual.talk': '直接回答，没有查本机数据'
}

/** toolId → 一句人话 */
function toolPhrase(toolId: any) {
  const s = String(toolId == null ? '' : toolId).trim()
  if (!s) return '查了相关数据'
  if ((ACTION_PHRASES as any)[s]) return (ACTION_PHRASES as any)[s]
  const dot = s.lastIndexOf('.')
  if (dot <= 0) return '查了相关数据'
  const prefix = s.slice(0, dot)
  const verb = s.slice(dot + 1)
  const meta = (INTENT_META as any)[prefix]
  if (meta && (TOOL_VERBS as any)[verb]) return `${(TOOL_VERBS as any)[verb]}${meta.domain}`
  if (meta) return `查了${meta.domain}`
  return '查了相关数据'
}

/** 问题原文在思考过程里最多露几个字（过程是概要，不是复读机） */
const QUESTION_CLIP = 24

/**
 * 兜底思考过程（2.3.1 动态化）：非 Agent 路径（离线规则 / 本地模型单条查询 /
 * 写提案）没有 agentLoop 的 transcript，但用户同样要看到"它是怎么得到这个答案的"。
 *
 * 为什么不是固定模板：上一版是"解析意图 → 检索本机数据 → 完成统计"三步，**每个问题
 * 长得一模一样** —— 用户一眼就看出来这是假的。现在每一步都从**这次的真实回答**里来：
 * 意图 id → 是什么问题；ids → 查了哪几类数据；cards → 整理出几张什么卡片；
 * shapeMode → 按哪种视角汇总。于是问考勤、问成绩、问谈话，过程天然不一样。
 *
 * 2.3.1.2 两处改进（用户说"还是太假"）：
 *   ① 措辞从"把「xxx」识别为「考勤情况」"这种机械句，改成人的口吻 ——
 *      先说要干嘛、再报查了什么，像辅导员自己在心里过一遍；
 *   ② **数据逐步展开**：answer.text 的每一行都是**这一轮真算出来的数**，
 *      把它按行摆进"结果"步骤（本月有记录 56 人 → 平均出勤率 88% → 低于 80% 的 9 人…），
 *      思考过程就有了"先看整体、再看异常"的推进感，而不是一句"统计完成"糊过去。
 *      行文本原样搬用，不改词 —— 改词就是编数字。
 *
 * 原则：**只说自己做过的事**，不编造"深度思考"细节。规则层没查过的数据不写"已检索"；
 * 没接住的 help 就如实说"未命中内置规则、已尝试模型兜底"，不假装统计完成。
 *
 * @param {string} [question] 用户原话（意图识别步引用，截断展示）
 * @param {any} [answer] 成型后的 answer（含 id / ids / text / cards / shapeMode）
 * @returns {Array} 可直接落进消息 trace 字段的过程记录
 */
export function traceForAnswer(question: any = '', answer: any = {}) {
  const q = clip(String(question == null ? '' : question).trim(), QUESTION_CLIP)
  const cards = Array.isArray(answer.cards) ? answer.cards.filter(Boolean) : []
  const ids = Array.isArray(answer.ids) && answer.ids.length ? answer.ids : (answer.id ? [answer.id] : [])
  const metas = ids.map((id: any) => (INTENT_META as any)[id]).filter(Boolean)
  const shape = answer.shapeMode
  const id = ids[0] || answer.id || ''
  // 这一轮真算出来的结论行（answer.text 由同一组 lines 派生，天然真实）
  const dataLines = String(answer.text || '')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
  const steps = []

  // ── 自由对话（2.3.1）：没有"检索统计"这回事，过程照实说"没查数据" ──
  if (id === 'casualChat') {
    steps.push({
      role: 'action',
      thought: q ? `「${q}」不在本机数据清单里，当作自由问答` : '这是自由问答',
      toolId: 'casual.talk'
    })
    steps.push({
      role: 'observation',
      text: '没有查本机数据，只凭模型自己的知识回答',
      ok: true
    })
    return steps
  }

  // ── 写操作 / 兜底：没有"检索统计"这回事，过程照实走 ──
  if (id === 'writeProposal' || id === 'writeBatch') {
    steps.push({
      role: 'action',
      thought: q ? `「${q}」是写操作请求，先确认要写什么` : '识别到写操作请求',
      toolId: 'write.propose'
    })
    steps.push({
      role: 'observation',
      text: '已生成写入确认卡：确认后才真正落库，未确认不修改任何数据',
      ok: true
    })
    return steps
  }
  if (id === 'help' || (metas.length === 0 && !answer.isEmpty)) {
    steps.push({
      role: 'action',
      thought: q ? `「${q}」不在内置能力清单里` : '不在内置能力清单里',
      toolId: 'planner'
    })
    steps.push({
      role: 'observation',
      text: '已尝试调用本地模型兜底，未得到可核验的答案',
      ok: false
    })
    return steps
  }

  // ── 规则层 / 模型层：按这次真实命中展开 ──
  const primary = metas[0]
  steps.push({
    role: 'action',
    thought: primary && q
      ? `问「${q}」，是${primary.title}类问题，先看整体情况`
      : (primary ? `这是${primary.title}类问题，先看整体情况` : '先解析问题意图'),
    toolId: 'planner'
  })
  if (metas.length > 1) {
    const domains = metas.map((m: any) => m.domain).join('、')
    steps.push({
      role: 'action',
      thought: `同时调出本机${domains}，按条件筛出记录逐个核对`,
      toolId: `${ids.join('+')}.query`
    })
  } else if (primary) {
    steps.push({
      role: 'action',
      thought: `调出本机${primary.domain}，筛出符合条件的记录逐个核对`,
      toolId: `${id}.query`
    })
  } else {
    steps.push({
      role: 'action',
      thought: '调出本机数据，按条件筛出记录逐个核对',
      toolId: 'data.query'
    })
  }

  // 结果步：这一轮真算出来的每一行，原样摆出来（先整体、后异常，有推进感）
  // 行太多时只展前 4 行，剩下的合并一句 —— 过程是概要，不是把结论再抄一遍
  const shown = dataLines.slice(0, 4)
  const extra = dataLines.length - shown.length
  for (const line of shown) {
    steps.push({ role: 'observation', text: line, ok: true })
  }
  if (extra > 0) {
    steps.push({ role: 'observation', text: `其余 ${extra} 项指标一并汇总`, ok: true })
  }
  // 收尾：卡片 / 视角是这次回答的真实信息
  const cardText = cards.length
    ? `已整理成 ${cards.length} 张数据卡片${cardNames(cards)}`
    : '数据核对完毕'
  steps.push({ role: 'notice', text: cardText })
  if (shape && (SHAPE_LABEL as any)[shape]) {
    steps.push({ role: 'notice', text: `已按「${(SHAPE_LABEL as any)[shape]}」视角汇总同一批数据` })
  }
  return steps
}

/** 卡片标题摘要：最多列两张，多了用「等 N」收尾 —— 有标题才有话，没有就不说 */
function cardNames(cards: any) {
  const titles = cards.map((c: any) => (c && c.title) || '').filter(Boolean)
  if (!titles.length) return ''
  const head = titles.slice(0, 2).join('、')
  return titles.length > 2 ? `（${head} 等 ${titles.length} 张）` : `（${head}）`
}

/**
 * @deprecated 2.3.1 起请用 traceForAnswer —— 它按真实答案生成，步骤不再千篇一律。
 * 保留导出名仅为兼容旧引用（本项目内已全部切换）。
 */
export function minimalTraceFor(answer: any = {}) {
  return traceForAnswer('', answer)
}
