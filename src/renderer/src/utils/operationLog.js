/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 操作日志的结构（批次四 · 4A）
 *
 * ── 先说要解决的那个问题 ─────────────────────────────────────────
 * 日志页从上线起就写着「操作会自动记录」，而 `store.logs` 里**只有 AI 写入和
 * 模型管理两条链会写**：`useCrud` 的增 / 改 / 删从头到尾没有调过 `addLog`。
 * 也就是说，辅导员手动改一百条记录，日志页一条都不会有 —— 页面底部那行
 * 「操作会自动记录」是一句 UI 说了、代码没做的事。这一批把它接上。
 *
 * ── 一条日志长什么样 ─────────────────────────────────────────────
 *   { id, timestamp,              ← 老字段，两个都没动（旧数据要接着能读）
 *     actor,                      ← 谁做的（settings.userName，缺省「本机用户」）
 *     module,                     ← 哪个模块（中文名，从集合名归一，见 moduleLabelOf）
 *     action,                     ← 添加 / 编辑 / 删除 / …
 *     target,                     ← 改了哪一条（"张伟 · 家庭经济困难认定"）
 *     before, after, diff,        ← 改前 / 改后 / 字段级差异
 *     count, source,              ← 批量条数 / 来源（manual / ai-write / import / system）
 *     detail }                    ← 给人看的一句话，列表直接显示（**老字段，保留**）
 *
 * ── 三个刻意的取舍 ───────────────────────────────────────────────
 * 1. `before` / `after` **只留发生过变化的那几个字段**，不是整条记录的快照。
 *    全量快照等于把每条记录在日志里再存一份：体积翻倍，而且身份证号、家庭
 *    情况这类敏感字段会被多复制一份（正是"敏感字段进备份"那类问题的形状）。
 *    日志要回答的是"改了什么"，不是"当时是什么"。
 * 2. 单个值超过 `DIFF_VALUE_MAX` 就截断，并**明说截断到多少字**。
 *    谈话内容动辄几百字，一次编辑存两份全文，5000 条日志能到几十 MB。
 *    截断是显式的（带原长），不是悄悄少半截。
 * 3. 不做"字段名翻译表"的第二份。字段中文名先从 `recordEditorFields` 取
 *    （档案抽屉里那一份，本来就存在）；取不到就用**原始 key** 显示 ——
 *    显示 `followUpDate` 比显示一个编出来的「回访」要诚实，编错了没人看得出来。
 */

import { DOMAINS } from './ai/entities'
import { getRecordEditor } from './recordEditorFields'

/** 日志保留天数（设置页可改）。 */
export const LOG_RETENTION_DEFAULT = 180

/**
 * 条数上限。
 *
 * 原来是 500。180 天保留 + 500 条上限是**自相矛盾**的两条规矩：一天改三十条，
 * 两个星期就把 180 天挤没了，"保留半年"根本没机会生效。放宽到 5000 条
 * （一条日志几百字节，满打满算两三 MB，落在 IndexedDB 里）之后，
 * 保留天数才是真的在起作用。
 */
export const MAX_LOGS = 5000

/** 单个字段值在日志里最多留多少字（超出部分截断并注明原长） */
export const DIFF_VALUE_MAX = 300

/**
 * 动作词表。
 *
 * 这是**筛选项**，不是白名单 —— 列不全只会让用户按别的类型筛不出来，
 * 不会让日志写不进去。新增一类要跟着补这里，否则筛选框里没有它。
 */
export const LOG_ACTIONS = ['添加', '编辑', '删除', '配置', '导入', '导出', '查看', '登录', '备份', '恢复', '批量删除',
  // 政策智库附件上的两个动作（批次七 · 7C）。它们**不是**「编辑」：改的是
  // 一份以万字计的正文 / 一个对象字段，走「编辑」的话字段差异只会是一团被截断的
  // JSON，人读不出来；这两个词本身就说清了发生了什么。
  '替换附件', '提取正文']

/** 不进 diff 的内部键：每次保存都在变，进来只会把真正的改动淹掉 */
const SKIP_FIELDS = new Set(['id', 'createdAt', 'updatedAt', 'revision'])

/**
 * 常见字段的中文名。
 *
 * 只收「哪个模块里都叫这个名字、且意思一样」的键。模块自己的字段名走
 * `recordEditorFields`，这份表**不是**那些字段的第二出处。
 */
const COMMON_FIELD_LABELS = {
  name: '姓名',
  studentName: '学生姓名',
  studentNo: '学号',
  className: '班级',
  grade: '年级',
  major: '专业',
  phone: '联系电话',
  date: '日期',
  notes: '备注',
  remark: '备注',
  status: '状态',
  level: '级别',
  type: '类型',
  title: '标题',
  content: '内容'
}

/**
 * 集合名 → 模块中文名。
 *
 * 首选 `ai/entities.js` 的 DOMAINS —— 那里本来就是"域 → 中文名"的唯一出处，
 * 再抄一份到日志这边，改了那边忘了这边就会两处不一致（这正是这个项目里
 * 反复出现的缺陷形状）。DOMAINS 没覆盖的几个（科创获奖/成果、日程表、
 * 座位表、自定义字段）在下面这张小表里补，**只补缺的那些**。
 */
const EXTRA_MODULE_LABELS = {
  // 科创获奖 / 成果在 store 上同时存在下划线与驼峰两套键（见 appStore 的
  // PART_ALIAS），日志按谁传进来就认谁，两种都得有名字。
  comp_awards: '科创获奖',
  compAwards: '科创获奖',
  comp_works: '科创成果',
  compWorks: '科创成果',
  zongce: '综合测评',
  node: '日程表',
  seatPlan: '座位表',
  custom: '自定义字段',
  settings: '设置',
  conversations: 'AI 对话记录',
  drafts: '写入草稿',
  attachments: '记录材料',
  reviewRounds: '班级评议批次',
  partyMeetings: '党团会议记录',
  announcements: '班级公告',
  applications: '学生申请',
  applicationSteps: '申请审批时间线',
  taskCollections: '任务收集',
  taskSubmissions: '任务提交',
  materials: '上传材料'
}

const DOMAIN_LABELS = (() => {
  /** @type {Record<string, string>} */
  const out = {}
  for (const d of Object.values(DOMAINS)) {
    if (d && d.collection && d.label && !out[d.collection]) out[d.collection] = d.label
  }
  return out
})()

/**
 * 集合名 → 给人看的模块名。
 * 认不出来就**原样返回集合名**（不猜、不编"其它"）——"其它"会让两条不同的
 * 日志看起来像同一个模块，排查时反而更费劲。
 */
/** @param {any} collection */
export function moduleLabelOf(collection) {
  const key = String(collection || '')
  return DOMAIN_LABELS[key] || (/** @type {Record<string, string>} */ (EXTRA_MODULE_LABELS))[key] || key
}

/** 字段名 → 中文名：先问档案抽屉那份配置，再问通用表，最后原样返回 key
 * @param {any} collection
 * @param {any} field
 */
export function fieldLabelOf(collection, field) {
  const editor = getRecordEditor(String(collection || ''))
  if (editor && Array.isArray(editor.fields)) {
    const hit = editor.fields.find((/** @type {any} */ f) => f && f.key === field)
    if (hit && hit.label) return hit.label
  }
  return (/** @type {Record<string, string>} */ (COMMON_FIELD_LABELS))[field] || String(field)
}

/**
 * 值的比较：`''`、`undefined`、`null` 视为同一件事（"没填"）。
 *
 * 这一条是必须的：表单交上来的是 `''`，而老记录里该键可能根本不存在。
 * 不归一的话，"打开一条记录、什么都不改、点保存"会给每个空字段都记一条
 * "从 '' 改成 undefined"的假改动，把真正的改动淹掉。
 */
/** @param {any} v */
function isBlank(v) {
  return v === '' || v === undefined || v === null
}

/**
 * @param {any} a
 * @param {any} b
 */
function sameValue(a, b) {
  if (isBlank(a) && isBlank(b)) return true
  if (Array.isArray(a) || Array.isArray(b)) {
    return JSON.stringify(a || null) === JSON.stringify(b || null)
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    return JSON.stringify(a) === JSON.stringify(b)
  }
  return a === b
}

/** 落到日志里的值：能 JSON 序列化，长文本截断并注明原长 */
/** @param {any} v */
function clipValue(v) {
  if (v === undefined || v === null) return ''
  let out = v
  if (typeof v === 'object') {
    try {
      out = JSON.stringify(v)
    } catch (_) {
      out = String(v)
    }
  }
  if (typeof out === 'string' && out.length > DIFF_VALUE_MAX) {
    return `${out.slice(0, DIFF_VALUE_MAX)}…（已截断，原长 ${out.length} 字）`
  }
  return out
}

/**
 * 字段级差异。
 *
 * @param {any} before 改前的记录（可以是空对象）
 * @param {any} after  改后的记录（**整条**，不是只有被改的字段）
 * @param {{collection?:string}} [opts] collection 用来取字段中文名
 *   （写成内联形状而不是 `{object}` + 花括号说明：后者 TS 取不到 `.collection`）
 * @returns {Array<{field:string,label:string,old:any,new:any}>}
 */
export function diffObjects(before, after, opts = {}) {
  const a = before && typeof before === 'object' ? before : {}
  const b = after && typeof after === 'object' ? after : {}
  const collection = opts.collection || ''
  const keys = []
  for (const k of Object.keys(a)) if (!SKIP_FIELDS.has(k)) keys.push(k)
  for (const k of Object.keys(b)) {
    if (!SKIP_FIELDS.has(k) && !keys.includes(k)) keys.push(k)
  }
  const out = []
  for (const field of keys) {
    if (sameValue(a[field], b[field])) continue
    out.push({
      field,
      label: fieldLabelOf(collection, field),
      old: clipValue(a[field]),
      new: clipValue(b[field])
    })
  }
  return out
}

/** 只留下 diff 里出现过的那几个字段 —— see the file header, 取舍 1 */
/**
 * @param {any} record
 * @param {any} fields
 */
function pickChanged(record, fields) {
  /** @type {Record<string, any>} */
  const out = {}
  if (!record || typeof record !== 'object') return out
  for (const f of fields) out[f] = clipValue(record[f])
  return out
}

/** 目标描述的取值顺序：先人、再事、最后 id */
const TARGET_KEYS = ['studentName', 'name', 'title', 'topic', 'course', 'activityName', 'type']
/** 这些键取出来的**就是人名** —— 导出诊断包时要按人名规则打码 */
const PERSON_KEYS = new Set(['studentName', 'name'])

/**
 * 一条记录在日志里的"叫什么"。
 *
 * 优先学生姓名（辅导员是按人找事的），其次记录的标题/主题/课程，最后退回 id。
 * 不是要一个完美的标题，是要一个"能在列表里认出是哪条"的东西。
 *
 * 额外返回 `person`：这段文字**是不是人名**。判断留给这里，是因为只有这里
 * 知道它取自哪个键；导出诊断包时"该不该按人名打码"全靠这一个布尔值 ——
 * 到了导出那一步再去猜"张伟"是不是人名，猜错的代价是一个学生的真名被写进
 * 发给别人的文件里。
 *
 * @returns {{text: string, person: boolean}}
 */
/** @param {any} record */
export function describeTarget(record) {
  if (!record || typeof record !== 'object') return { text: '', person: false }
  for (const k of TARGET_KEYS) {
    const v = record[k]
    if (typeof v === 'string' && v.trim()) return { text: v.trim(), person: PERSON_KEYS.has(k) }
  }
  return { text: record.id ? String(record.id) : '', person: false }
}

/**
 * 组装一条日志（不含 id / timestamp —— 那两个由 store.addLog 统一发）。
 *
 * @param {{collection?:string, action?:string, actor?:string, before?:object, after?:object,
 *   target?:string, person?:boolean, count?:number, source?:string, detail?:string, extra?:object}} [p]
 *   collection 集合名（同时用来算模块名）；action 动作词（见 LOG_ACTIONS）；actor 操作者；
 *   before 改前（编辑才有；新增没有）、after 改后；target 目标描述（不给就从 after/before 里推）；
 *   person 目标是不是人名（不给时按推出来的来源判断）；count 批量条数；
 *   source = manual / ai-write / import / system；detail 覆盖默认的那句话；
 *   extra 追加字段（如 AI 写入的 origin / undo）。
 */
export function buildLogEntry({
  collection, action, actor, before, after, target, person, count, source = 'manual', detail, extra
} = {}) {
  const module = moduleLabelOf(collection)
  // 差异只在**改**（前后都有）时算。新增 / 删除只给一边，那时候"差异"会把
  // 整条记录的每个字段都列成"从空改成X"，几十行噪声，而真正要说的
  // 一句话是"删了张伟那条处分"—— 那句话在 target 与 action 里。
  const isEdit = before && after && typeof before === 'object' && typeof after === 'object'
  const diff = isEdit ? diffObjects(before, after, { collection }) : []
  const fields = diff.map(d => d.field)
  const described = target ? { text: String(target), person: false } : (describeTarget(after).text ? describeTarget(after) : describeTarget(before))
  const name = target ? String(target) : described.text
  const isPerson = person !== undefined ? !!person : described.person
  const entry = /** @type {Record<string, any>} */ ({
    actor: String(actor || ''),
    module,
    action: String(action || '操作'),
    target: name,
    detail: detail != null ? String(detail) : [module, name].filter(Boolean).join(' · '),
    source: String(source || 'manual')
  })
  if (isPerson && name) entry.person = true
  if (typeof count === 'number' && Number.isFinite(count)) entry.count = count
  if (diff.length) {
    entry.diff = diff
    entry.before = pickChanged(before, fields)
    entry.after = pickChanged(after, fields)
  }
  if (extra && typeof extra === 'object') Object.assign(entry, extra)
  return entry
}

/**
 * 往 store 里记一条日志 —— 各写入路径**统一走这一个函数**。
 *
 * 收在这里而不是每个视图各写一段，是因为下面这三条规矩必须处处一致，
 * 而"每个调用点自己记得"正是会漏的那种：
 *   · 编辑但一个字段都没变 → 不记（"打开看一眼再点保存"不该刷一条空日志）
 *   · 写日志失败 → 只报控制台，**不能让已经落库的保存看起来像失败**
 *   · store 上没有 addLog（单测里的假 store）→ 安静跳过
 *
 * `detail` 是**这一行给人看的话**（日志列表直接显示它）。它必须在这张参数表里
 * 被显式转发：`buildLogEntry` 一直收这个参数，而 `logChangeTo` 曾漏了它 ——
 * 于是调用方写 `detail: '成绩导入（成绩.csv）：新增 300 条'`，落到日志页的却是
 * 兜底那句「成绩管理」。**它不报错、不抛异常，只是把话说丢了**，所以只有把日志
 * 页点开才看得出来（2026-10-07 在打包前的实测里撞上）。此前几个调用点是把
 * detail 塞进 `extra` 绕过去的（`extra` 会被 Object.assign 合并进去），
 * 那条路继续有效：两处都传时以 `extra` 为准。
 *
 * @param {{addLog?:Function}} store
 *   只需要 `addLog` 这一个方法（下面那句 `typeof store.addLog !== 'function'` 是真会走到的分支：
 *   单测里的假 store 就没有它）。写成 `{object}` 会让这两处取值都报错。
 * @param {{collection?:string, action?:string, before?:object, after?:object, count?:number,
 *   source?:string, detail?:string, extra?:object}} [options]
 *   参数与 buildLogEntry 同一套；**`detail` 必须在这里被显式转发**（见上面那段）。
 *
 * @returns {false|Object|true} 没记成 → `false`；记成了 → 那条日志（`addLog`
 *   没返回东西时退回 `true`）。**凡是当布尔用都成立**；需要日志 id 的调用方
 *   （如"撤销这次导入"要把台账挂在日志上）才读它的 `id`。
 */
export function logChangeTo(store, { collection, action, before, after, count, source, detail, extra } = {}) {
  if (!store || typeof store.addLog !== 'function') return false
  const entry = buildLogEntry({ collection, action, before, after, count, source, detail, extra })
  if (action === '编辑' && !(entry.diff && entry.diff.length)) return false
  try {
    return store.addLog(entry) || true
  } catch (error) {
    console.error('[操作日志] 写入失败', error)
    return false
  }
}

/**
 * 按保留天数裁掉过期日志。输入按"新的在前"（store 就是这个顺序）。
 *
 * 注意比较的是**本地日期**而不是 UTC 时刻：用户心里"180 天"是按日历数的，
 * 而 timestamp 是 ISO(UTC)。用时刻直接减 180×24h，在东八区会把当天早上的
 * 日志提前算成过期。
 */
/** @param {any} logs */
export function pruneLogs(logs, { retentionDays = LOG_RETENTION_DEFAULT, now = new Date(), max = MAX_LOGS } = {}) {
  const list = Array.isArray(logs) ? logs : []
  const days = Number(retentionDays)
  const cutoff = Number.isFinite(days) && days > 0
    ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).getTime()
    : null
  const out = cutoff == null
    ? list.slice()
    : list.filter((l) => {
      const t = new Date(l && l.timestamp).getTime()
      // 时间戳认不出来的条目**保留**：宁可留一条没法归期的日志，
      // 也不要因为一次格式问题把用户的记录整批删掉。
      if (Number.isNaN(t)) return true
      return t >= cutoff
    })
  return out.length > max ? out.slice(0, max) : out
}
