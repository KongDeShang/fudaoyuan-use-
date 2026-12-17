/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * AI 会话的落盘形状。
 *
 * 会话存在 `appStore.conversations` 里 —— 那是早就留好的位置（已在 getSnapshot /
 * restoreFromSnapshot / 备份 / 数据体检 里挂着），于是三层持久化
 * （IndexedDB → localStorage → 内存）一份都不用重写。
 *
 * 这个文件只干两件纯事：**存的时候挑字段，读的时候接住脏数据**。
 * 抽出来是因为"挑哪些字段"是个有真实后果的决定，不该埋在组件里靠肉眼保证：
 *   · 白名单而不是整条丢进去 —— 否则日后给消息加一个临时态（比如 streaming），
 *     就会被无声写进磁盘，下次读回来变成一颗"永远在流式"的定时状态；
 *   · 上限截断 —— 会话是**整库一起写盘**的（备份也是），聊久了会把每次保存都拖慢；
 *   · 读回来要重算下一个 id —— 不重算就与 `++msgCounter` 撞车，
 *     界面上表现为"新提问把上一条覆盖掉"（v-for 的重复 key）。
 *
 * ── 多会话 ────────────────────────────────────────────────────
 * `store.conversations` 从一开始就是个**数组**，只是一直只用第 0 个 —— 所以
 * 多会话不必动持久化层，动的是"这一层怎么读它、怎么写它"。
 *
 * 两个上限都有真实取舍，所以都**写在界面上**（不静默）：
 *   · 每个会话最多 MAX_MESSAGES 条 —— 超了丢**最早的**，该会话记 `truncated`，
 *     界面顶上说一句；不说的话用户只会觉得"我明明问过这句"。
 *   · 最多 MAX_SESSIONS 个会话 —— 超了丢**最久没用过的**。丢整个会话而不是继续
 *     丢消息，是因为会话边界是用户看得见的边界（列表里少一行，比每条悄悄少一点强）。
 */
import { displayText } from './answerLayout'

/** 会话最多留多少条消息（保留最近的） */
export const MAX_MESSAGES = 200
/** 最多留多少个会话（保留最近用过的） */
export const MAX_SESSIONS = 20
/** 标题最长几个字（列表一行放得下），超了截断加省略号 */
const TITLE_MAX = 24

/** 每条消息落盘的字段 —— 白名单，见文件头 */
const STORED_FIELDS = [
  'id', 'role', 'content', 'authority', 'note', 'time',
  // 路由与轮次只用于诊断/恢复，不含问题原文。partial 记录“这条是部分结果”。
  'turnId', 'route', 'routeIntent', 'routeReasons', 'partial', 'partialNote', 'failure',
  // A-1：这条回答的数字截至哪个时点。存下来，重开会话后「数据截至」徽标还在。
  'dataAt',
  // 界面上打出来的那几行（`answerLayout` 排版后的正文）。**存它，但读回来时
  // 一律现算覆盖**（见 withShown）：磁盘上这份只能是"写盘那一刻打字机的进度"，
  // 恰好在那时关窗就是半句话。
  'shown',
  'narration', 'narrationLabel', 'refs', 'isHelp', 'isEmpty', 'question',
  // 兜底那两件事：这句是**泛问还是跑题**（`clarify`），以及**原因在不在档位上**
  // （`tierGap`）。两条都必须在白名单里，漏掉哪一条，正文与按钮就各少一半：
  //   · 少了 clarify，"你是想问哪方面？点一个试试"在**重开会话后**退化成
  //     "可以再问我"（界面只能按 isHelp 走另一支）—— 这是个既有的隐性 bug，
  //     2026-10-08 一并修掉；
  //   · 少了 tierGap，正文里"当前档位回复不了"那句还在，下面那个
  //     「看档位对比」却没了 —— 说了原因不给出口，正是这一轮要修的那个东西。
  'clarify', 'tierGap', 'tierGapNote',
  // 意外失败（规则层统计出错）的那一条，界面据此挂"重试"。必须存：
  // 不存的话，重开会话后"重试上一句"的出口就没了，用户只能把原问题再打一遍。
  'error',
  // AI 比对徽标（模块 A）：这条是模型规划 / 模型查询答的 + 实体被档案纠正几处。
  // 存下来，历史气泡读回后仍显示「模型提议 · 算法核验」，不会退化成"无徽标的旧气泡"。
  'engine', 'corrected',
  // 回答被输出上限掐断（自由问答/RAG）：存下来，重开会话后「继续写」按钮才还在。
  'truncated',
  // 兜底那一句下面的建议按钮。以前是界面按当前页面现算的，所以不必存；
  // 现在按钮随页面变，**存下来记的是"当时给的是哪几条"** —— 只按读回来的
  // 当前页面重算，历史气泡会显示成"这条回答当时建议的是别的页面的问法"。
  'suggest',
  // 结构化卡片（3c-2）。**必须存**：它画的是那一次算出来的那批数字，
  // 而"那批数字"（当时筛选了什么、按什么切的）已经不在消息里了 ——
  // 不存的话，历史气泡要么没有图；要么只能拿今天的全量数据重画一张，
  // 那会比现在这张更糟：图上的数和同一段文字对不上，且看不出来。
  'cards',
  // RAG 依据（批次 9）：哪几组记录、各几条。存下来，历史气泡仍能说清"参考了什么"。
  'sources',
  // 「换个视角」的按钮由此而来（3c-3）：答了哪几个栏目、当前是哪一种视角。
  // 也必须存 —— 读回来时若这两项没了，老气泡会拿"今天的能力表"重新给一排按钮，
  // 而它当时答的栏目和视角都已经不在消息里了（表现是"当前视角"那个按钮又冒出来）。
  'ids', 'shapeMode',
  // AI 写操作的提案卡（writeTools/writeOps/writeConfirm 一条链）。必须存：
  // 确认/取消发生在**当时**，但气泡要一直留在会话里说清"那天 AI 帮你写了什么"。
  // 存的是净化后的展示形状（title/summary/diff/status），不存 plan 与原文。
  'writeProposal',
  // 批量写的确认卡（一条提问里写了多张卡）。**和上面那张一样必须存** ——
  // 漏在白名单外时，`out.writeProposals` 恒为 undefined，下面那句
  // `Array.isArray(undefined) ? … : []` 把它悄悄变成空数组：
  // 一次落盘、重新打开会话，确认卡整片消失，而会话里那段"我帮你写了 3 条"
  // 的文字还在。这不是"少了张卡"，是界面在说一句磁盘对不上的话。
  'writeProposals',
  // AI 文件上传导入的提案卡（ai/import 链路）。必须存：确认/完成后的结果汇总、
  // 失败条目与撤销入口都要在重开会话后仍看得见；只存净化后的展示形状。
  'fileImport'
]

/** 允许的视角取值。白名单而不是"任意字符串"：界面拿它和 shapeLenses 的 mode 比对 */
const SHAPE_MODES = ['rank', 'group', 'trend', 'compare']

/**
 * 认识的卡片形状。白名单的理由和视角表一样：形状不认识的卡片，界面按自己的
 * 直觉去画只会画出空图（见 sanitizeCards 的说明），
 * 而**报告页对认不出的形状是整块丢掉**（htmlReport.renderCard）——
 * 所以这里放过一种形状之前，那两个地方必须都已经认识它。
 *   bars / trend：column 图与时间柱（answerShape 产出）
 *   csv：只记模块 id 与行数，报告页打开时现生成（moduleExport 产出）
 */
const CARD_KINDS = ['bars', 'trend', 'csv']

/**
 * 写提案允许的状态。磁盘上可能是旧版本写的 —— 认不出的状态一律标 expired。
 * `rolledback`（写进去过、又撤回来了）与 `cancelled`（从没写过）必须分开：
 * 界面上两者都是一枚徽标，混成一个就再也看不出"这条到底动没动过数据"。
 */
const WRITE_STATUSES = ['pending', 'done', 'cancelled', 'rolledback', 'invalid', 'failed', 'expired']

/**
 * 写提案卡是**磁盘上的数据**，界面要按它画确认卡 —— 形状不对的一律净化：
 * 只留 { id, title, summary, status, diff } 五个字段，diff 只留
 * { field, label, old, new }。**不落 plan**：plan 是当时的提取参数，
 * 会话恢复后已不可再执行（写操作只在当下可确认），落盘它只会
 * 让磁盘上多一份旧参数。
 */
/** @param {any} raw */
function sanitizeWriteProposal(raw) {
  if (!raw || typeof raw !== 'object') return null
  const status = WRITE_STATUSES.includes(raw.status) ? raw.status : 'expired'
  return {
    id: typeof raw.id === 'string' ? raw.id : '',
    title: typeof raw.title === 'string' ? raw.title : '',
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    status,
    targetLabel: typeof raw.targetLabel === 'string' ? raw.targetLabel : '',
    impact: Math.max(0, Math.min(999, Number(raw.impact) || 0)),
    impactUnit: typeof raw.impactUnit === 'string' ? raw.impactUnit : '条记录',
    riskLevel: raw.riskLevel === 'sensitive' ? 'sensitive' : 'normal',
    riskText: typeof raw.riskText === 'string' ? raw.riskText : '',
    diff: (/** @type {any[]} */ (Array.isArray(raw.diff) ? raw.diff : []))
      .filter(d => d && d && typeof d === 'object' && typeof d.label === 'string')
      .map(d => ({
        field: typeof d.field === 'string' ? d.field : '',
        label: d.label,
        old: typeof d.old === 'string' ? d.old : '',
        new: typeof d.new === 'string' ? d.new : ''
      }))
      .slice(0, 20)
  }
}

const FILE_IMPORT_STATUSES = ['pending', 'done', 'cancelled', 'rolledback', 'invalid', 'failed', 'expired']

/** @param {any} v */
function finiteCount(v) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(0, Math.min(999999, Math.floor(n))) : 0
}

/** 文件导入卡片：磁盘上只留展示形状，不存原始表格、文件内容与待确认队列。 */
/** @param {any} raw */
function sanitizeFileImport(raw) {
  if (!raw || typeof raw !== 'object') return null
  const str = (/** @type {any} */ v) => (typeof v === 'string' ? v : '')
  const rows = (/** @type {any} */ arr, /** @type {any} */ max) => (Array.isArray(arr) ? arr : []).slice(0, max)
  const stats = raw.stats && typeof raw.stats === 'object'
    ? {
        totalRows: finiteCount(raw.stats.totalRows),
        validRows: finiteCount(raw.stats.validRows),
        added: finiteCount(raw.stats.added),
        updated: finiteCount(raw.stats.updated),
        skipped: finiteCount(raw.stats.skipped),
        failed: finiteCount(raw.stats.failed),
        duplicates: finiteCount(raw.stats.duplicates),
        unchanged: finiteCount(raw.stats.unchanged),
        warnings: finiteCount(raw.stats.warnings),
        rooms: finiteCount(raw.stats.rooms),
        students: finiteCount(raw.stats.students)
      }
    : null
  const result = raw.result && typeof raw.result === 'object'
    ? {
        added: finiteCount(raw.result.added),
        updated: finiteCount(raw.result.updated),
        skipped: finiteCount(raw.result.skipped),
        error: str(raw.result.error),
        rolledBack: !!raw.result.rolledBack,
        removed: finiteCount(raw.result.removed),
        restored: finiteCount(raw.result.restored),
        recovery: raw.result.recovery && typeof raw.result.recovery === 'object'
          ? {
              browser: !!raw.result.recovery.browser,
              path: str(raw.result.recovery.path).slice(0, 260),
              dir: str(raw.result.recovery.dir).slice(0, 260)
            }
          : null
      }
    : null
  return {
    id: str(raw.id),
    title: str(raw.title).slice(0, 80),
    fileName: str(raw.fileName).slice(0, 160),
    collection: str(raw.collection).slice(0, 60),
    label: str(raw.label).slice(0, 60),
    status: FILE_IMPORT_STATUSES.includes(raw.status) ? raw.status : 'expired',
    summary: str(raw.summary).slice(0, 1200),
    stats,
    // 待确认问题只在当下可操作；历史卡只保留已确认/失败的结果，不需要再回放表单。
    questions: [],
    changes: rows(raw.changes, 40).filter((c) => c && typeof c === 'object').map((c) => ({
      label: str(c.label).slice(0, 120),
      old: str(c.old).slice(0, 180),
      new: str(c.new).slice(0, 180)
    })),
    skippedRows: rows(raw.skippedRows, 80).filter((r) => r && typeof r === 'object').map((r) => ({
      line: finiteCount(r.line),
      reason: str(r.reason).slice(0, 200)
    })),
    warnings: rows(raw.warnings, 30).filter((w) => w && typeof w === 'object').map((w) => ({
      line: finiteCount(w.line),
      message: str(w.message).slice(0, 200)
    })),
    logId: str(raw.logId).slice(0, 120),
    result
  }
}

/** 失败原因是磁盘上的数据：只留界面认识的字段，不认识的原因整块丢掉。 */
/** @param {any} raw */
function sanitizeFailure(raw) {
  if (!raw || typeof raw !== 'object') return null
  const code = typeof raw.code === 'string' ? raw.code : ''
  if (!code) return null
  return {
    code,
    title: typeof raw.title === 'string' ? raw.title : '',
    detail: typeof raw.detail === 'string' ? raw.detail : '',
    actionLabel: typeof raw.actionLabel === 'string' ? raw.actionLabel : '',
    retryable: !!raw.retryable,
    // 空回答的下一步不是“原样重发”，而是把原问题预填回输入框让用户改写。
    draft: !!raw.draft,
    route: typeof raw.route === 'string' ? raw.route : ''
  }
}

/**
 * 一条 ref 允许带的 query 键，**只有这几个** —— 它们会被直接塞进路由 query。
 *
 * 这张表是**必须的**：7D 的出处链接（`policy` / `policyPage` / `policyClause`，
 * 点了带你到政策库并翻到 AI 引用的那一页）如果没在这里登记，症状是
 * **只坏一半**：刚回答完那一下点得开，关掉应用再打开、翻到历史消息里再点，
 * 就退化成一个只跳 /policy 的普通链接 —— 而屏幕上不会有任何提示说"这条链坏了"。
 */
const REF_QUERY_KEYS = ['class', 'policy', 'policyPage', 'policyClause']

/**
 * 结论下面的入口（refs）同样是磁盘上的数据，界面要拿它决定**点谁**。
 *
 * 批次一之后一条 ref 可能是"打开某个学生的档案"（带 studentId）或
 * "看某个班全班"（带 className + query.class），7D 起还有"打开政策原文那一页"。
 * 这些值都会被直接喂给 `openGlobalProfile` / 路由 query。带一个非字符串的
 * studentId 进去，表现是抽屉打开一片"未找到该学生"，或者路由 query 里出现
 * `[object Object]`。所以按白名单收字段，与 suggest / cards 同一套理由。
 * 老数据（只有 label + route 的那种）照旧通过 —— 不认识的字段只是被丢掉。
 */
/** @param {any} raw */
function sanitizeRefs(raw) {
  if (!Array.isArray(raw)) return []
  const str = (/** @type {any} */ v) => (typeof v === 'string' ? v : '')
  return raw
    .filter(r => r && typeof r === 'object' && typeof r.route === 'string')
    .map(r => {
      /** @type {Record<string, any>} */
      const out = { label: str(r.label) || r.route, route: r.route }
      if (str(r.studentId)) { out.studentId = r.studentId; out.studentName = str(r.studentName) }
      const q = r.query && typeof r.query === 'object' ? r.query : null
      if (q) {
        /** @type {Record<string, any>} */
        const kept = {}
        for (const k of REF_QUERY_KEYS) if (str(q[k])) kept[k] = q[k]
        // className 与 query.class 是一对：只有 class 真的在时才算"看某个班"
        if (str(r.className) && kept.class) out.className = r.className
        if (Object.keys(kept).length) out.query = kept
      }
      if (str(r.section)) out.section = r.section
      return out
    })
    .slice(0, 8)
}

/**
 * 卡片是**磁盘上的数据**（可能是旧版本写的，也可能被人手工改过），
 * 而界面要按它画柱子、算宽度 —— 所以形状不对的一律丢掉，不是"尽力渲染"。
 * 一半可信的卡片比没有卡片更坏：柱子高度来自 value，value 是字符串时
 * 宽度会算成 NaN，画出来是一排零宽的空气。
 *
 * 「认哪些形状」以 **CARD_KINDS** 为准，别在这里另写一串字面量 ——
 * 这一层丢掉一种卡片，屏幕上不会报错，只会**少一块**（报告页对认不出的形状
 * 同样是整块丢），所以加形状时三处（这里、htmlReport、两个视图）要一起认。
 */
/** RAG 依据（批次 9）：只留 `{label, count}`，条目有上限。 */
/** @param {any} raw */
function sanitizeSources(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter(s => s && typeof s.label === 'string' && s.label && Number(s.count) > 0)
    .map(s => ({
      label: s.label,
      count: Math.floor(Number(s.count)),
      // 记录摘要只是"可核对"的辅助文本：最多 3 条、每条最多 160 字，
      // 防止历史会话被大段片段撑大。
      items: (/** @type {any[]} */ (Array.isArray(s.items) ? s.items : []))
        .filter(t => typeof t === 'string' && t.trim())
        .slice(0, 3)
        .map(t => t.slice(0, 160))
    }))
    .slice(0, 12)
}

/** @param {any} raw */
function sanitizeCards(raw) {
  if (!Array.isArray(raw)) return []
  const num = (/** @type {any} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const rows = (/** @type {any} */ arr) => (Array.isArray(arr) ? arr : [])
    .filter(r => r && typeof r.label === 'string' && r.label)
    .map(r => {
      /** @type {Record<string, any>} */
      const out = {
        label: r.label,
        value: num(r.value),
        // text 是**给界面直接打印的字符串**。缺了就退回空串（界面据此显示成
        // 只有柱子没有数），而不是让界面拿 value 自己拼一句 —— 那正是
        // 卡片约定 ① 要避免的第二套格式化
        text: typeof r.text === 'string' ? r.text : ''
      }
      // 名次与样本量（批次八）**不是装饰，是排版的算据**：正文里那一行该不该
      // 省掉，就看卡片有没有把这两样画出来（见 answerLayout.coveredByRow）。
      // 丢掉它们的后果不是"少画一列"，而是**同一条回答在有/无磁盘往返时排版不同**：
      // 刚答完是提要 + 卡片，重开会话后突然又全长回来了 —— 两边都"看起来正常"，
      // 只有把两次截图摆在一起才看得出。所以它们必须活过落盘。
      // 没有就不写这个键（本文件的惯例，见 sanitizeRefs 的 out.section）：
      // 两千行每条都挂一个 `"rank":null` 是白占几十 KB。
      if (num(r.rank) != null) out.rank = num(r.rank)
      if (typeof r.meta === 'string' && r.meta) out.meta = r.meta
      return out
    })
    // 行数上限从 50 提到 2000。原来那个 50 是"防整库写盘变大"，但它同时把
    // **报告页**也一起截了：问「前100名」再重新打开这条会话，报告页那张标题写着
    // 「取前 100 名」的图只剩 50 根柱子 —— 和 12 那个上限是同一类错（见
    // answerShape §卡片 约定 ③）。卡片一行就是一"个学生/班级/月份"，本身被
    // 数据量封顶，40 字节上下；2000 行 ≈ 80 KB 是防手工改过的磁盘数据的兜底，
    // 不是替用户决定看多少条。
    .slice(0, 2000)
  return raw
    .filter(c => c && CARD_KINDS.includes(c.kind))
    .map(c => {
      const title = typeof c.title === 'string' ? c.title : ''
      // csv 卡片是**指向数据的指针**（模块 id + 当时的行数），不含正文 ——
      // 报告页打开时按当前数据现生成（见 moduleExport.expandCsvCard）。
      // 它必须活过落盘：丢掉它，重新打开会话后那条回答就只剩"完整 CSV 在报告页"
      // 的正文和一张空卡片，而报告页里一个字节都没有。
      if (c.kind === 'csv') {
        return {
          kind: 'csv',
          title,
          moduleId: typeof c.moduleId === 'string' ? c.moduleId : '',
          rows: num(c.rows)
        }
      }
      return {
        kind: c.kind,
        title,
        unit: typeof c.unit === 'string' ? c.unit : '',
        note: typeof c.note === 'string' ? c.note : '',
        delta: typeof c.delta === 'string' ? c.delta : '',
        // 度量名（「加权平均分」）。和行上的 rank / meta 是同一种东西：
        // 正文里那一行允许被省掉，依据就是卡片画了它（answerLayout 的
        // coveredByRow 会把这个词从正文行里抠掉）。丢了它，同一条回答在有/无
        // 磁盘往返时排版不同 —— 界面上还挂着「明细」，看起来完全正常。
        ...(typeof c.metric === 'string' && c.metric ? { metric: c.metric } : {}),
        // 只留这个类型**认的那一个**数组：bars 没有 points、trend 没有 rows。
        // 两个都写上"更整齐"，但那样存下来/读回来的形状和内存里算出来的
        // 就不是同一个了 —— 卡片是同一份数据的两种摆法，形状再分叉一次没好处
        ...(c.kind === 'bars' ? { rows: rows(c.rows) } : { points: rows(c.points) })
      }
    })
    // 卡片是上面用 `...c` 拼出来的，TS 收窄不了这个判别式（它推出来的联合没有真正的判别字段），
    // 于是这里显式取值并单独判——顺带挡住"卡片形状不对"这种数据问题（不是靠运气不崩）。
    .filter((/** @type {any} */ c) => {
      if (c.kind === 'csv') return !!c.moduleId
      const list = c.kind === 'bars' ? c.rows : c.points
      return Array.isArray(list) && list.length > 0
    })
    .slice(0, 8)
}

/**
 * 补上 `shown` —— 界面上要打出来的那几行（提要 + 明细，卡片已经画过的重复行
 * 不在其中，规则见 answerLayout.js）。
 *
 * **一律现算，绝不读 `m.shown`。** 两条理由，任一条都够：
 *   · 写盘那一刻打字机可能还没打完 —— 磁盘上那份是"半句话"，读回来就是一条
 *     永远只显示一半的历史气泡（而且看起来完全像是排版坏了）；
 *   · `shown` 本来就是 `authority` + `cards` 的**纯函数**。存它只是为了让磁盘
 *     上的消息形状与内存里一致；真值永远在这里重算。顺带的好处是：哪天排版
 *     规则改了，旧会话按新规则重排一遍，而不是永久留着当年的排版。
 *
 * 所以这是个**派生字段**，谁都不该把它当输入读。落盘那条路（toStoredMessages）
 * 与读回那条路（loadMessages）都从这里过，两条路的 shown 才不可能对不上。
 */
const withShown = (/** @type {any} */ msg) => ({ ...msg, shown: displayText(msg.authority, msg.cards) })

/**
 * 把内存里的消息列表转成可落盘的纯数据。
 * @param {Array<any>} messages
 * @returns {Array<any>} 新数组（调用方可直接交给 store，不会有 Proxy 残留）
 */
export function toStoredMessages(messages) {
  const list = Array.isArray(messages) ? messages : []
  const plain = list.map(m => {
    /** @type {Record<string, any>} */
    const out = {}
    for (const k of STORED_FIELDS) out[k] = m ? m[k] : undefined
    // 缺省值补齐：读回来时模板直接读这些字段，undefined 会让 v-if 判断和
    // 字符串拼接出现 `undefined` 字样
    return withShown({
      ...out,
      id: Number(out.id) || 0,
      role: out.role === 'user' ? 'user' : 'assistant',
      // 学生敏感字段**全文落盘**（用户已确认：数据纯本机、不加密、所有信息可查，
      // 隐私开关已删除）。历史上这里做过"只留指针"的治理，现已随产品决策移除。
      content: out.content || '',
      authority: out.authority || '',
      note: out.note || '',
      time: out.time || '',
      turnId: Number(out.turnId) || 0,
      route: typeof out.route === 'string' ? out.route : '',
      routeIntent: typeof out.routeIntent === 'string' ? out.routeIntent : '',
      routeReasons: (Array.isArray(out.routeReasons) ? out.routeReasons : [])
        .filter(x => typeof x === 'string').slice(0, 6),
      partial: !!out.partial,
      partialNote: String(out.partialNote || ''),
      failure: sanitizeFailure(out.failure),
      // 叙述层状态。**只落 'done'**：'running' 是模板临时态，正好在生成时关窗
      // 就会把它写进磁盘，下次读回来是一颗"永远在润色"的定时状态 ——
      // 正是这个文件开头说的那种"白名单没挑干净"的故障。读回来时它一律是 'none'，
      // 气泡上就不会挂一个永远转不完的圈。
      narration: out.narration === 'done' ? 'done' : 'none',
      // 这一条为什么没润色（具名原因的原话）。**要存**：那是关于这条答案的、
      // 永久有效的事实（"当时数字校验没过"），不是临时态；不存的话，一条
      // 失败过的结论读回来与"压根没打算润色"长得一模一样。
      narrationLabel: out.narrationLabel || '',
      refs: sanitizeRefs(out.refs),
      // 建议按钮只留 {label, text} 两个字符串字段：这份数据会经磁盘往返
      // （还可能被手工改过），界面上渲染出点不动的空按钮是最难查的一类故障
      suggest: (Array.isArray(out.suggest) ? out.suggest : [])
        .filter(q => q && typeof q.label === 'string' && typeof q.text === 'string')
        .map(q => ({ label: q.label, text: q.text })),
      cards: sanitizeCards(out.cards),
      sources: sanitizeSources(out.sources),
      // 只留字符串、只留认识的视角：这不是"防坏人"，是防**界面拿到一个它不认识的
      // 视角名**去和按钮比对 —— 那样每个按钮都会显示成"不是当前视角"，
      // 用户点哪个都像是没反应
      ids: (Array.isArray(out.ids) ? out.ids : []).filter(x => typeof x === 'string').slice(0, 8),
      shapeMode: SHAPE_MODES.includes(out.shapeMode) ? out.shapeMode : null,
      isHelp: !!out.isHelp,
      isEmpty: !!out.isEmpty,
      // 两个布尔值都要**显式落成布尔**：模板拿它们做 v-if（`msg.tierGap`）和
      // 三元（`msg.clarify ? … : …`），而这份数据要经磁盘往返、还可能被手工改过 ——
      // 留一个 undefined 进去，读回来就是"按钮时有时无"。
      clarify: !!out.clarify,
      tierGap: !!out.tierGap,
      error: !!out.error,
      // 出口动作只认这两个值，其余一律落成 ''（＝不挂出口）。
      // 与 tierGap 同样的理由：这份数据经磁盘往返、可能被手工改过，
      // 而界面拿它决定"按钮去下载还是去看档位对比" —— 读回一个不认识的值，
      // 界面就会退化成默认那个（把"去下载"变成"去升级"，一句指错路的话）。
      tierGapAction: out.tierGapAction === 'download' || out.tierGapAction === 'upgrade'
        ? out.tierGapAction
        : '',
      tierGapNote: String(out.tierGapNote || ''),
      question: out.question || '',
      writeProposal: sanitizeWriteProposal(out.writeProposal),
      writeProposals: (Array.isArray(out.writeProposals) ? out.writeProposals : [])
        .map(sanitizeWriteProposal)
        .filter(Boolean)
        .slice(0, 12),
      fileImport: sanitizeFileImport(out.fileImport)
    })
  })
  // 截断保留最近的：JSON 往返一次，确保交出去的是纯数据（没有 reactive 引用）
  const kept = plain.length > MAX_MESSAGES ? plain.slice(-MAX_MESSAGES) : plain
  return JSON.parse(JSON.stringify(kept))
}

/**
 * 从 store 里读回会话。
 *
 * 输入是**别人写过的数据**（可能是旧版本写的、也可能被手工改过 JSON），
 * 所以这里全部当作不可信：形状不对就当没有，绝不半信半疑地塞进界面。
 *
 * @param {Array<any>} saved  store.conversations
 * @returns {{ messages: Array<any>, nextId: number }} 没有可用的会话时 messages 为空数组
 */
export function loadMessages(saved) {
  const first = Array.isArray(saved) ? saved[0] : null
  /** @type {any[]} */
  const raw = first && Array.isArray(first.messages) ? first.messages : []
  const messages = raw
    .filter(m => m && typeof m === 'object' && (m.role === 'user' || m.role === 'assistant'))
    // cards / ids / shapeMode 也过一遍同一把筛子：读回来这条路的数据
    // **从没经过 toStoredMessages**（旧版本写的、或手工改过的），
    // 只挑字段不挑形状等于没挑
    .map(m => withShown({
      ...m,
      cards: sanitizeCards(m.cards),
      sources: sanitizeSources(m.sources),
      ids: (/** @type {any[]} */ (Array.isArray(m.ids) ? m.ids : [])).filter(x => typeof x === 'string').slice(0, 8),
      shapeMode: SHAPE_MODES.includes(m.shapeMode) ? m.shapeMode : null,
      isEmpty: !!m.isEmpty,
      turnId: Number(m.turnId) || 0,
      route: typeof m.route === 'string' ? m.route : '',
      routeIntent: typeof m.routeIntent === 'string' ? m.routeIntent : '',
      routeReasons: (/** @type {any[]} */ (Array.isArray(m.routeReasons) ? m.routeReasons : []))
        .filter(x => typeof x === 'string').slice(0, 6),
      partial: !!m.partial,
      partialNote: String(m.partialNote || ''),
      failure: sanitizeFailure(m.failure),
      writeProposal: sanitizeWriteProposal(m.writeProposal),
      writeProposals: (Array.isArray(m.writeProposals) ? m.writeProposals : [])
        .map(sanitizeWriteProposal)
        .filter(Boolean)
        .slice(0, 12),
      fileImport: sanitizeFileImport(m.fileImport),
      // 叙述层状态走同一条规矩：只认 'done'。写入口已经拦过 'running'，
      // 但读回来这条路（旧版本写的、手工改过的 JSON）从不经过 toStoredMessages ——
      // 磁盘上真躺着一个 'running'，读回来就是一个永远转不完的润色圈，
      // 而生成它的那一轮早在几天前就结束了。
      narration: m.narration === 'done' ? 'done' : 'none',
      narrationLabel: typeof m.narrationLabel === 'string' ? m.narrationLabel : '',
      // 入口（批次一之后带 studentId / className）也过同一把筛子。**这条路才是
      // 真正要筛的那条**：它读的是别人写过、或手工改过的 JSON，从没经过 toStoredMessages。
      refs: sanitizeRefs(m.refs),
      // 模板拿这两个做三元与 v-if（"你是想问哪方面"那句、以及「看档位对比」按钮）。
      // 真值与假值本身够用，但**形状要与出口那条路一致**：同一个字段在内存里是布尔、
      // 从磁盘读回来是 'yes' / 1，下一次谁拿它做 `=== true` 就又是一处只有
      // "手工改过的那个文件"才会复现的故障。
      clarify: !!m.clarify,
      tierGap: !!m.tierGap,
      error: !!m.error,
      streaming: false
    }))
    .slice(-MAX_MESSAGES)
  // 下一条消息的序号：必须接在已有 id 之后，否则 v-for 的 key 重复，
  // 新消息会把旧的那条顶掉
  const nextId = messages.reduce((max, m) => Math.max(max, Number(m.id) || 0), 0)
  return { messages, nextId }
}

/* ────────────────────────────── 多会话 ────────────────────────────── */

/** 一串话压缩成一个标题：换行/连续空白压成单空格，超长截断 */
const clip = (/** @type {any} */ s) => {
  const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim()
  return t.length > TITLE_MAX ? `${t.slice(0, TITLE_MAX)}…` : t
}

/**
 * 会话标题 = **第一条用户说的话**（截断）。
 *
 * 不用"第 N 个会话"或时间戳：列表里一眼要能认出"这是问成绩那次"，
 * 而用户自己打的字就是最好的tag。没有用户消息时（不可能持久化，防御式）给个中性名。
 */
/** @param {any[]} messages */
export function sessionTitle(messages) {
  const list = Array.isArray(messages) ? messages : []
  const first = list.find(m => m && m.role === 'user' && String(m.content || '').trim())
  return clip(first ? first.content : '') || '新的对话'
}

const num = (/** @type {any} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/** 会话级上下文：只留会影响指代的四项，空值不留。 */
/** @param {any} raw */
function sanitizeSessionContext(raw) {
  if (!raw || typeof raw !== 'object') return null
  /** @type {Record<string, any>} */
  const out = {}
  for (const key of ['className', 'semesterLabel', 'studentId', 'studentName', 'page']) {
    const value = raw[key]
    if (typeof value === 'string' && value.trim()) out[key] = value.trim().slice(0, 200)
  }
  return Object.keys(out).length ? out : null
}

/** 上一轮任务：只留问题与结论摘要，不复制整段回答。 */
/** @param {any} raw */
function sanitizeLastTask(raw) {
  if (!raw || typeof raw !== 'object') return null
  const question = typeof raw.question === 'string' ? raw.question.trim().slice(0, 200) : ''
  if (!question) return null
  return {
    question,
    summary: typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 240) : '',
    at: num(raw.at)
  }
}

/** 会话记录 → 可落盘的纯数据（**不含消息净化**：消息那一步走 toStoredMessages） */
/** @param {any} rec */
function slimSession(rec) {
  return {
    id: typeof rec.id === 'string' && rec.id ? rec.id : '',
    title: clip(rec.title) || '新的对话',
    createdAt: num(rec.createdAt),
    updatedAt: num(rec.updatedAt),
    truncated: !!rec.truncated,
    active: !!rec.active,
    context: sanitizeSessionContext(rec.context),
    lastTask: sanitizeLastTask(rec.lastTask),
    messages: Array.isArray(rec.messages) ? rec.messages : []
  }
}

/**
 * 把 store 里那一坨当**不可信输入**读成会话列表。
 *
 * 三种历史形状都要接住，因为 `conversations` 这个字段一路没改过名：
 *   ① 最新：`[{id,title,createdAt,updatedAt,truncated,active,messages}]`
 *   ② 第 2 刀那版：`[{id:'main',title,updatedAt,messages}]`（没有 createdAt）
 *   ③ 更早：**整份就是一个消息数组**（还没有会话这一层）——
 *      `backup.test.js` 里那份 `[{id:1,role:'user',content:'问问看'}]` 就是形状 ③，
 *      认不出来就会把它当"没有会话"整个丢掉，用户的对话记录凭空消失。
 *
 * 认不出的记录一律**不要**（不是"尽力兜底"）：半可信的会话会以"只有半截话"的样子
 * 出现在列表里，而用户没法判断少了什么。
 *
 * @returns {{ sessions: Array<any>, activeId: string|null }} 按 updatedAt 降序（最近用的在前）
 */
/** @param {any} saved */
export function loadSessions(saved) {
  const arr = Array.isArray(saved) ? saved : []
  /** @type {any[]} */
  const out = []

  // ③ 整份是消息数组：包成一个会话。id 用固定值而不是随机值 ——
  //    每次读都生成新 id 会让"当前会话"在两次读取之间对不上
  if (arr.length && arr.every(e => e && (e.role === 'user' || e.role === 'assistant'))) {
    const messages = loadMessages([{ messages: arr }]).messages
    if (messages.length) {
      out.push(slimSession({ id: 'legacy', title: sessionTitle(messages), messages }))
    }
    return { sessions: out, activeId: out.length ? out[0].id : null }
  }

  for (const raw of arr) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.messages)) continue
    const messages = loadMessages([{ messages: raw.messages }]).messages
    // 空会话不占位置：新建了没说话就退出，下次启动不该多出一行空白
    if (!messages.length) continue
    const rec = slimSession({
      ...raw,
      id: typeof raw.id === 'string' && raw.id ? raw.id : `s${num(raw.updatedAt)}`,
      title: raw.title || sessionTitle(messages),
      createdAt: num(raw.createdAt) || num(raw.updatedAt),
      messages
    })
    if (!out.some(s => s.id === rec.id)) out.push(rec)
  }

  out.sort((a, b) => b.updatedAt - a.updatedAt)
  const kept = out.slice(0, MAX_SESSIONS)
  // 上次看到的是哪一条：记在记录上（`active`），读不到了就退回"最近用过的"
  const active = kept.find(s => s.active) || kept[0] || null
  return { sessions: kept, activeId: active ? active.id : null }
}

/**
 * 把一条会话并进已存列表（存盘就是每次都用它拼出完整数组）。
 *
 * 三件事的顺序有讲究：
 *   ① 空会话先丢掉 —— 没说过话的会话落盘，下次启动列表里多一行点开是空的；
 *   ② 同 id 的**替换**（不是追加）—— 追加重叠会让列表里出现两条同名会话，
 *      而用户点哪一条、看到的分别是新版还是旧版，是纯粹的运气；
 *   ③ 截到 MAX_SESSIONS 时丢**最久没用过的**（排序后取前 N）。
 *
 * @param {Array<any>} list 已存的会话（**已净化**，即 loadSessions 的产物或本函数上一次的输出）
 * @param {Object} record 当前会话的新记录（messages 必须已经过 toStoredMessages）
 * @param {string|null} activeId 哪一条是"当前正在看的"
 */
export function upsertStoredSession(list, record, activeId = null) {
  const kept = (Array.isArray(list) ? list : []).filter(s => s && typeof s === 'object')
  const rec = slimSession(record)
  const withNew = rec.messages.length
    ? [...kept.filter(s => s.id !== rec.id), rec]
    : kept.filter(s => s.id !== rec.id)
  return withNew
    .map(s => slimSession(s))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_SESSIONS)
    .map(s => ({ ...s, active: s.id === activeId }))
}

/**
 * 搜索：标题或**任何一条消息的正文**里出现关键词（不看大小写）。
 *
 * 只搜标题是不够的 —— 会话标题是第一条问题，而用户记得的往往是**后面**某一句
 * （"那次问宿舍的"）。搜正文才找得回来。
 */
/**
 * @param {any} sessions
 * @param {any} query
 */
export function filterSessions(sessions, query) {
  const list = Array.isArray(sessions) ? sessions : []
  const q = String(query == null ? '' : query).trim().toLowerCase()
  if (!q) return list
  return list.filter(s => {
    if (String(s.title || '').toLowerCase().includes(q)) return true
    const msgs = Array.isArray(s.messages) ? s.messages : []
    return msgs.some((/** @type {any} */ m) => String((m && m.content) || '').toLowerCase().includes(q) ||
      String((m && m.authority) || '').toLowerCase().includes(q))
  })
}

/** 列表要显示的元信息（**不含消息正文**：列表不需要，带上就是每帧搬 4000 条字符串） */
/** @param {any} s */
export function sessionMeta(s) {
  return {
    id: String((s && s.id) || ''),
    title: clip(s && s.title) || '新的对话',
    updatedAt: num(s && s.updatedAt),
    truncated: !!(s && s.truncated),
    count: Array.isArray(s && s.messages) ? s.messages.length : 0
  }
}
