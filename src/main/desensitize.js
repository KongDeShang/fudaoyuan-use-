/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 导出诊断包时的脱敏（批次四 · 4C）。
 *
 * ── 这是整个 4C 里唯一一处"漏一个就等于把学生数据发出去"的地方 ──
 * 诊断包是要用户**主动发给自己以外的人**（开发者、技术支持）的。所以这一层
 * 的口径不是"尽量脱敏"，是**默认不导出任何值**：
 *   · 认得出是哪类字段的，按那一类的规则打码（姓名留首尾、学号留头尾…）
 *   · 认得出是"内容类"的（谈话记录、家庭情况、心理、成绩、处分），
 *     整个值换成 `[已脱敏]` —— 这类没有"打码后还能用"的中间态
 *   · 认不出来的，**也过一遍兜底扫描**（把混在里面的手机号、身份证号、
 *     长数字串打掉），而不是原样放行
 *
 * ── 为什么不是"整份日志都不导出" ────────────────────────────────
 * 因为日志的**字段名**和**动作**才是诊断要的信息（"改成绩时崩了"、"这条
 * 编辑记成了添加"），值本身对排查没用。所以留下 `字段名 + 值有没有变`，
 * 值全部按上面的规则处理 —— 诊断能力几乎不损失，泄露面归零。
 *
 * ── 与渲染层 `utils/ai/answerDraft.js` 的 maskName 不是同一条规则 ──
 * 那个是给 AI 回答**在界面上**显示用的（保留姓氏：张三 → 张*），这一份是
 * 给**发出去的文件**用的（保留首尾：张三 → 张*三，欧阳修 → 欧*修）。
 * 两处规则不同是有意的：界面上的字用户自己看得见全部数据，打码只为"截图
 * 不外传"；导出文件是离开这台机器的。**不要因为"看起来重复"把它们并掉**。
 *
 * 主进程与渲染层是两套运行时（这边是 CommonJS，那边是 ESM），这份实现
 * 不能 require 渲染层的任何东西，所以字段名表在这里是**独立的一份**。
 */

/** 内容类字段的替代值 —— 这类字段没有"打码后还能用"的中间态 */
const MASK = '[已脱敏]'

/* ────────────────────────────── 四个打码函数 ────────────────────────────── */

/**
 * 姓名：留首尾，中间打码。张三 → 张*三，欧阳修 → 欧*修，欧阳修文 → 欧**文。
 *
 * 两字姓名**插**一个星号（张*三）而不是变成"张*"：后者和"单字姓名"在界面上
 * 长得一样，报告里就分不出"这人叫张三"还是"这人叫张"。多一个字符，换回
 * 一条读得出来的记录。
 *
 * 单字姓名整个打成 `*`：保留它就等于没打码（一个姓氏也是姓名）。
 * @param {any} name
 */
function maskName(name) {
  const s = String(name == null ? '' : name).trim()
  if (!s) return ''
  if (s.length === 1) return '*'
  return `${s[0]}${'*'.repeat(Math.max(1, s.length - 2))}${s[s.length - 1]}`
}

/**
 * 学号：留头 4 位 + 尾 2 位。2024010001 → 2024****01。
 *
 * 六位及以下整个打掉 —— 学号普遍是 8~12 位，"留头留尾"对短号来说什么也没挡住
 * （"202401" 变成 "2024*1"，剩下五位仍然能对号入座）。
 * @param {any} no
 */
function maskStudentNo(no) {
  const s = String(no == null ? '' : no).trim()
  if (!s) return ''
  if (s.length <= 6) return '*'.repeat(s.length)
  return `${s.slice(0, 4)}${'*'.repeat(s.length - 6)}${s.slice(-2)}`
}

/** 手机号：留头 3 位 + 尾 4 位。13812345678 → 138****5678
 * @param {any} phone
 */
function maskPhone(phone) {
  const s = String(phone == null ? '' : phone).trim()
  if (!s) return ''
  if (s.length <= 7) return '*'.repeat(s.length)
  return `${s.slice(0, 3)}${'*'.repeat(s.length - 7)}${s.slice(-4)}`
}

/** 身份证号：只留前 6 位（地址码）与后 4 位
 * @param {any} id
 */
function maskIdCard(id) {
  const s = String(id == null ? '' : id).trim().replace(/\s+/g, '')
  if (!s) return ''
  if (s.length <= 10) return '*'.repeat(s.length)
  return `${s.slice(0, 6)}${'*'.repeat(s.length - 10)}${s.slice(-4)}`
}

/* ────────────────────────────── 兜底扫描 ────────────────────────────── */

// 先长后短：18 位身份证要先于 8 位长数字被匹配，否则会被学号规则切碎
const RE_ID_CARD = /\b\d{17}[\dXx]\b/g
const RE_PHONE = /\b1[3-9]\d{9}\b/g
const RE_LONG_DIGITS = /\b\d{8,}\b/g

/**
 * 兜底：一段自由文本里"看着像手机号 / 身份证号 / 学号"的部分按对应规则打码。
 *
 * 这是**最后一道网**，用在两处：字段名认不出来的值，以及 target / detail
 * 这类本身就是拼出来的字符串。宁可把一串八位数字多打一次码（比如某个统计
 * 数字），也不能让学号因为"字段名没认出来"整串漏出去。
 * @param {any} text
 */
function maskText(text) {
  return String(text == null ? '' : text)
    .replace(RE_ID_CARD, (m) => maskIdCard(m))
    .replace(RE_PHONE, (m) => maskPhone(m))
    .replace(RE_LONG_DIGITS, (m) => maskStudentNo(m))
}

/* ────────────────────────────── 字段归类 ────────────────────────────── */

/**
 * 按**字段 key** 归类。全部用精确匹配（`^...$`）而不是"包含"：
 * `className`（班级名）包含 `name`，用包含式判断会把班级名按人名打成"计*机"。
 */
// ⚠️ 必须标成 `Array<[string, RegExp]>`：不标时 TS 把 `['name', /…/]` 这种数组字面量
// 推成**异构数组** `(string | RegExp)[][]`，于是下面 `re.test(...)` 报
// 「string | RegExp 上没有 test」。与 importScope 那次是同一个坑。
/** @type {Array<[string, RegExp]>} */
const KEY_RULES = [
  ['idcard', /^(idcard|idcardno|idnumber|idno|id_no|cardno|passport)$/i],
  ['phone', /^(phone|mobile|tel|telephone|contactphone|parentphone|guardianphone|emergencyphone)$/i],
  ['studentno', /^(studentno|stuno|sno|xh|studentid)$/i],
  // `emergencyContact` 归到"人"而不是"电话"：这个 key 在系统里存的是联系人**姓名**，
  // 按电话规则打码会得到一个纯星号串，既读不出是个人也读不出是个号
  ['name', /^(studentname|name|realname|parentname|guardianname|emergencycontact)$/i],
  ['content', /(notes?|remark|content|family|psych|talk|record|address|dorm|bank|score|punish|aid|subsid|situation|reason|desc)$/i]
]

/** 按**中文标签**归类。日志里的 diff 带着 recordEditorFields 给的 label。 */
/** @type {Array<[string, RegExp]>} */
const LABEL_RULES = [
  ['idcard', /身份证|证件号|护照/],
  ['phone', /电话|手机|联系方式|联系电话/],
  ['studentno', /学号|编号/],
  ['name', /姓名|联系人/],
  ['content', /内容|备注|说明|情况|记录|地址|住址|宿舍|成绩|分数|处分|心理|家庭|银行卡|困难|资助|描述|原因/]
]

/** 字段 → 'idcard' | 'phone' | 'studentno' | 'name' | 'content' | ''
 * @param {any} field
 * @param {any} label
 */
function classifyField(field, label) {
  const key = String(field == null ? '' : field)
  const lbl = String(label == null ? '' : label)
  for (const [kind, re] of KEY_RULES) if (re.test(key)) return kind
  for (const [kind, re] of LABEL_RULES) if (re.test(lbl)) return kind
  return ''
}

/**
 * 一个字段值 → 可以写进导出文件的形式。
 *
 * 认不出来的字段走 `maskText` 而不是原样放行 —— 这是"默认不导出"那句
 * 在代码里的样子：只有**通过兜底扫描仍然不变的值**才会原样出现在报告里。
 * @param {any} value
 * @returns {any}
 */
function desensitizeValue(value, { field = '', label = '' } = {}) {
  if (value == null) return value
  if (typeof value === 'object') {
    // 对象 / 数组（如 tags: ['a','b']）逐项处理，不整体 JSON.stringify ——
    // 串起来再打码会把各段之间的边界抹掉，身份证号可能跨段被漏掉。
    if (Array.isArray(value)) return value.map((v) => desensitizeValue(v, { field, label }))
    /** @type {Record<string, any>} */
    const out = {}
    for (const [k, v] of Object.entries(value)) out[k] = desensitizeValue(v, { field: k })
    return out
  }
  const s = String(value)
  switch (classifyField(field, label)) {
    case 'idcard': return maskIdCard(s)
    case 'phone': return maskPhone(s)
    case 'studentno': return maskStudentNo(s)
    case 'name': return maskName(s)
    case 'content': return s ? MASK : s
    default: return typeof value === 'number' || typeof value === 'boolean' ? value : maskText(s)
  }
}

/* ────────────────────────────── 一条日志 ────────────────────────────── */

/**
 * 导出时**只保留**这些键。
 *
 * 白名单而不是黑名单：日志条目以后可能长出新的字段（AI 写入的 `undo`
 * 里就存着一份可回滚的快照，那是完整的学生记录），黑名单要每加一个字段
 * 就有人记得来补一条，早晚会漏。白名单相反 —— 新字段默认不导出，
 * 想导出得有人明确写一行。
 */
const EXPORTED_LOG_KEYS = ['id', 'timestamp', 'actor', 'module', 'action', 'target', 'count', 'source']

/** 一条操作日志 → 可以写进导出文件的副本（不改原对象）
 * @param {any} entry
 */
function desensitizeLog(entry) {
  if (!entry || typeof entry !== 'object') return null
  /** @type {Record<string, any>} */
  const out = {}
  for (const k of EXPORTED_LOG_KEYS) {
    if (entry[k] !== undefined) out[k] = entry[k]
  }

  // 目标：标记了 person 的整条就是人名；没标记的也可能夹着学号/手机号，
  // 一律过兜底扫描。detail 是"模块 · 目标"拼出来的，先把目标换掉再扫。
  const rawTarget = String(entry.target == null ? '' : entry.target)
  const safeTarget = entry.person ? maskName(rawTarget) : maskText(rawTarget)
  if (out.target !== undefined) out.target = safeTarget
  if (entry.detail !== undefined) {
    let d = String(entry.detail)
    if (entry.person && rawTarget) d = d.split(rawTarget).join(safeTarget)
    out.detail = maskText(d)
  }

  // diff / before / after：三者同源，字段名与 label 留着，值按字段归类处理。
  /** @type {Record<string, any>} */
  const labels = {}
  if (Array.isArray(entry.diff)) {
    for (const d of entry.diff) if (d && d.field) labels[d.field] = d.label
    out.diff = entry.diff.map((/** @type {any} */ d) => {
      if (!d || typeof d !== 'object') return { field: '', label: '', old: MASK, new: MASK }
      const opts = { field: d.field, label: d.label }
      return { field: d.field, label: d.label, old: desensitizeValue(d.old, opts), new: desensitizeValue(d.new, opts) }
    })
  }
  for (const side of ['before', 'after']) {
    const src = entry[side]
    if (!src || typeof src !== 'object') continue
    /** @type {Record<string, any>} */
    const dst = {}
    for (const [k, v] of Object.entries(src)) dst[k] = desensitizeValue(v, { field: k, label: labels[k] })
    out[side] = dst
  }
  return out
}

/** 一批日志 → 可以导出的副本（坏条目直接丢掉，不进包也不报错）
 * @param {any} logs
 */
function desensitizeLogs(logs) {
  if (!Array.isArray(logs)) return []
  return logs.map(desensitizeLog).filter(Boolean)
}

module.exports = {
  MASK,
  maskName,
  maskStudentNo,
  maskPhone,
  maskIdCard,
  maskText,
  classifyField,
  desensitizeValue,
  desensitizeLog,
  desensitizeLogs
}
