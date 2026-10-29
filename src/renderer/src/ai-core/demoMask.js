/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 演示模式脱敏（第 6 期）。
 *
 * ## 它要堵的那个洞
 *
 * 演示模式**只在显示层打码是不够的**：录屏讲到一半点一下「导出档案」，
 * 或者按一下打印、问一句 AI，明文就从另一条路出去了。
 * 所以这一层的口径是：**演示模式下，凡是离开界面的东西都走同一份脱敏**。
 *
 * ## 为什么收在一个纯函数里，而不是各导出点自己写
 *
 * 一处漏掉就等于没做。规则收在一处（认字段名 → 打码），导出、打印、AI 正文都调它，
 * 漏掉哪一处是能看出来的；散在五个文件里看不出来。
 *
 * ## 与主进程那份 desensitize.js 的关系
 *
 * 那一份是给**发出去的文件**用的（诊断包，留首尾：张三 → 张*三）；
 * 这一份是给**屏幕与演示**用的（保留姓氏：张三 → 张*），与界面上 AI 回答的
 * 姓名打码同一套规则。两处规则不同是有意的，见 desensitize.js 的注释 ——
 * 不要因为看起来重复就把它们并掉。
 *
 * ## 记什么、不记什么
 *
 * · 认得出是哪类字段的，按那一类打码（姓名 / 学号 / 电话 / 身份证 / 地址）；
 * · **内容类**（谈话记录、备注、说明）整段换成 [已脱敏] —— 这类没有
 *   「打码后还能用」的中间态；
 * · 认不出来的原样保留（演示要的是能讲下去，不是把整份档案变成空白）。
 */

export const DEMO_MASK = '[已脱敏]'
/** 演示模式下导出物末尾挂的说明 —— 让人知道这不是原件 */
export const DEMO_NOTE = '（演示模式：姓名与证件信息已打码）'

/** 演示模式开着没有。settings 里那个开关是唯一判据。
 * @param {any} settings
 */
export function demoModeOn (settings) {
  return !!(settings && settings.demoMode === true)
}

/**
 * 演示模式下**要打码的名单**：开关开着 + 名册里的姓名；关着时给空数组。
 *
 * 抽出来是为了「一处判据」：报告页、名单导出、气泡显示投影、复制按钮，
 * 四处读的都是这一个函数 —— 各自写一遍 `settings.demoMode && students.map(...)`，
 * 迟早有一处写成 `demoMode` 的别的形状（字符串 'true'、1），而那一处就静默地不脱敏了。
 * @param {any} store
 */
export function demoNamesOf (store) {
  if (!demoModeOn(store && store.settings)) return []
  return (/** @type {any[]} */ ((store && store.students) || [])).map(s => s && s.name).filter(Boolean)
}
/** 姓名：保留姓氏（与界面上 AI 回答的姓名打码同一套规则）。单字姓名不动。
 * @param {any} name
 * @returns {string}
 */
export function maskNameForDemo (name) {
  const s = String(name == null ? '' : name)
  if (s.length <= 1) return s
  // DM-5：多个人名（张伟、李娜）按顿号/逗号逐段打码；空格不算分隔符
  // （带空格的整串仍按整名处理，保持 property 测试的整串语义）。
  if (/[、,，]/.test(s)) {
    return s.split(/([、,，])/).map(part => (part.trim() ? maskNameForDemo(part.trim()) : part)).join('')
  }
  return s[0] + '*'.repeat(s.length - 1)
}

/**
 * @param {any} s
 * @param {any} head
 * @param {any} tail
 */
function maskKeepEnds (s, head, tail) {
  const v = String(s == null ? '' : s)
  if (v.length <= head + tail) return '*'.repeat(v.length)
  return v.slice(0, head) + '*'.repeat(v.length - head - tail) + v.slice(v.length - tail)
}

/** 学号 / 考号：留头 2 尾 2 */
/** @param {any} v */
export function maskStudentNoForDemo (v) { return maskKeepEnds(v, 2, 2) }
/** 电话：留头 3 尾 4（138****0000 这种认得出是电话，但打不通） */
/** @param {any} v */
export function maskPhoneForDemo (v) { return maskKeepEnds(String(v == null ? '' : v).replace(/\D/g, ''), 3, 4) }
/** 身份证：留头 4 尾 4 */
/** @param {any} v */
export function maskIdCardForDemo (v) { return maskKeepEnds(v, 4, 4) }
/** 地址：只留前 6 个字（够说明是哪儿，不够找到人） */
/** @param {any} v */
export function maskAddressForDemo (v) {
  const s = String(v == null ? '' : v)
  return s.length <= 6 ? s : s.slice(0, 6) + '…'
}

/* 字段名判据。按**字段名**分而不是按值 —— 值长得像什么的都有，
   而字段名是这一层唯一稳定的信息（档案、记录、表单共用同一批字段名）。 */

/* 人名的字段名是**枚举**的，不是「以 Name 结尾」：
   后者会把 className / examName / ruleName / fileName 一起当成姓名打掉。
   这是写用例时当场逮到的 —— className 被打成了 计****，
   而班级名在演示里恰恰是要能看见的东西。 */
const PERSON_PREFIX = 'student|guardian|member|contact|teacher|parent|user|real|full|emergency|family'
// ⚠️ PERSON_PREFIX 里的 | 必须**自己再加一层括号**：
// 写成 `'^(name|姓名|' + P + 'name|' + P + '_name)$'` 的话，name 只会接到**最后一个**
// 前缀上（变成 ^(…|familyname|…)$），studentName 这种就漏掉了 —— 用例逮到的。
// DM-5：会议记录的人名字段是 attendees/participants（不是 name 结尾），并入姓名判据。
const NAME_KEY = new RegExp('^(name|姓名|(' + PERSON_PREFIX + ')name|(' + PERSON_PREFIX + ')_name|attendees|participants|成员|参与人)$', 'i')
// DM-5：graduate 的联系方式字段叫 contact（不是 phone/mobile）；contactName / contactPerson
// 是人名不是电话，用负向断言排掉。
const PHONE_KEY = /(phone|mobile|tel|电话|手机|contact(?!name|person))/i
const ID_KEY = /(idcard|idno|idcardno|身份证)/i
const NO_KEY = /(studentno|examno|学号|考号)/i
const ADDR_KEY = /(address|addr|homeaddr|住址|地址)/i
// DM-5：工作总结/党团会议的内容字段叫 summary / 纪要，与谈话内容同一口径。
const CONTENT_KEY = /(content|note|remark|detail|memo|desc|summary|内容|备注|说明|记录正文|纪要)/i

/**
 * 按字段名给一个值打码。认不出来就原样返回（演示要能讲下去）。
 * @param {string} key 字段名
 * @param {*} value
 */
export function maskValueForDemo (key, value) {
  if (value == null || value === '') return value
  const k = String(key == null ? '' : key)
  if (CONTENT_KEY.test(k)) return DEMO_MASK
  if (NAME_KEY.test(k)) return maskNameForDemo(value)
  if (PHONE_KEY.test(k)) return maskPhoneForDemo(value)
  if (ID_KEY.test(k)) return maskIdCardForDemo(value)
  if (NO_KEY.test(k)) return maskStudentNoForDemo(value)
  if (ADDR_KEY.test(k)) return maskAddressForDemo(value)
  return value
}

/**
 * 把一张「表头 + 行」的扁平表格整张按表头字段名打码（导出 CSV / Excel / 打印模板用）。
 *
 * 扁平行已经丢掉了字段名（姓名、电话这些语义只剩在表头里），所以这里拿
 * 第 i 列表头当字段名，对每个单元格走 maskValueForDemo。表头认不出来就原样保留。
 * 返回新数组，不动入参。
 *
 * @param {any[]} headers
 * @param {any[][]} rows
 * @returns {any[][]}
 */
export function maskTableForDemo (headers, rows) {
  const keys = (Array.isArray(headers) ? headers : []).map((/** @type {any} */ h) => String(h == null ? '' : h))
  return (Array.isArray(rows) ? rows : []).map((/** @type {any[]} */ row) =>
    (Array.isArray(row) ? row : []).map((/** @type {any} */ cell, /** @type {number} */ i) =>
      maskValueForDemo(keys[i] || '', cell)))
}

/**
 * 把一个对象/数组整棵递归打码（导出物、打印数据都过它）。
 * 不改原对象：返回新对象，调用方那边的数据一个字都不动。
 * @param {any} value
 * @returns {any}
 */
export function maskDeepForDemo (value, depth = 0) {
  if (depth > 8 || value == null) return value
  if (Array.isArray(value)) return value.map(v => maskDeepForDemo(v, depth + 1))
  if (typeof value !== 'object') return value
  // 档案里大量字段是「{ label: '学号', value: '2023…' }」这种对子：
  // 语义在 **label** 上而不在键名上（键名一律叫 value），所以拿 label 当键来判。
  // 少了这一条，basics / household / contact 里那些字段一个都打不上码 ——
  // 而它们正是「姓名 / 学号 / 电话 / 住址」所在的地方（也是写用例时发现的）。
  if (typeof value.label === 'string' && Object.prototype.hasOwnProperty.call(value, 'value')) {
    // ⚠️ value 本身也可能是**一组对象**（「家庭成员」「多值字段」就是这样），
    // 那种形状要走递归而不是 maskValueForDemo —— 后者只认标量，遇到数组会原样放行。
    // 这条是深度测试逮到的：`{label:'家庭成员', value:[{name:'张建国', phone:'139…'}]}`
    // 曾经**整块不脱敏**地进了导出物，而界面上一切正常。
    const v0 = value.value
    const masked = (v0 && typeof v0 === 'object')
      ? maskDeepForDemo(v0, depth + 1)
      : maskValueForDemo(value.label, v0)
    return { ...value, value: masked }
  }
  // 非普通对象（Date / RegExp / Map / Set / 类实例）**原样返回**：
  // Object.entries(new Date()) 是空的，照着遍历会把它变成一个 `{}` ——
  // 那是"脱敏时顺手把数据改坏"，比漏打码更难发现（导出物里日期变成空对象）。
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) return value
  /** @type {Record<string, any>} */
  const out = {}
  for (const [k, v] of Object.entries(value)) {
    if (v && typeof v === 'object') out[k] = maskDeepForDemo(v, depth + 1)
    else out[k] = maskValueForDemo(k, v)
  }
  return out
}

/**
 * 把一段**自由文本**里出现过的已知姓名打掉（报告、正文、CSV 这类已经拼好的文本用）。
 *
 * 为什么需要它：按字段名打码解决不了「姓名被拼进了一句话里」——
 * 「张伟挂科 2 门」这句话里没有叫 name 的字段。所以这一层要的是**名单**。
 *
 * 长的先替换：先换「欧阳修文」再换「欧阳修」，否则长的会被切成两半（只打掉前半截）。
 * @param {any} text
 * @param {any[]} names
 */
export function maskTextForDemo (text, names = []) {
  let s = String(text == null ? '' : text)
  const list = [...new Set((Array.isArray(names) ? names : [])
    .map(n => String(n == null ? '' : n))
    .filter(n => n.length >= 2))].sort((a, b) => b.length - a.length)
  for (const n of list) {
    if (!s.includes(n)) continue
    s = s.split(n).join(maskNameForDemo(n))
  }
  return s
}

/**
 * 递归地把一个结构里**所有的字符串**过一遍姓名打码（卡片、要点、表格行都是这种）。
 * 只动字符串，不碰数字 / 布尔 / 键名 —— 卡片的结构不能被改坏（报告要照常排版）。
 * @param {any} value
 * @param {any[]} names
 * @returns {any}
 */
/**
 * 自由文本里的手机号 / 身份证号打码（G-7）。
 *
 * 按字段名打码挡不住「电话 139… 写在谈话内容里」这种形状；演示模式下凡是
 * 离开界面的文本（导出、报告、AI prompt）都要过这一层。11 位手机号与 18 位
 * 身份证的形态足够明确，不会误伤统计数字。
 * @param {any} text
 * @returns {string}
 */
export function maskContactTextForDemo (text) {
  return String(text == null ? '' : text)
    .replace(/\b1[3-9]\d{9}\b/g, (m) => maskPhoneForDemo(m))
    .replace(/\b\d{17}[\dXx]\b/g, (m) => maskIdCardForDemo(m))
}

/**
 * @param {any} value
 * @param {any[]} [names]
 * @param {number} [depth]
 * @returns {any}
 */
export function maskStringsForDemo (value, names = [], depth = 0) {
  if (depth > 8 || value == null) return value
  if (Array.isArray(value)) return value.map(v => maskStringsForDemo(v, names, depth + 1))
  if (typeof value === 'string') return maskContactTextForDemo(maskTextForDemo(value, names))
  if (typeof value !== 'object') return value
  // 同 maskDeepForDemo：非普通对象原样返回，别把 Date 遍历成 `{}`
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) return value
  /** @type {Record<string, any>} */
  const out = {}
  for (const [k, v] of Object.entries(value)) out[k] = maskStringsForDemo(v, names, depth + 1)
  return out
}
/** 演示模式下给导出文本挂一句说明（已经挂了就不重复挂）
 * @param {any} text
 */
export function withDemoNote (text) {
  const s = String(text == null ? '' : text)
  return s.includes(DEMO_NOTE) ? s : s + '\n\n' + DEMO_NOTE + '\n'
}
