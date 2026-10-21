/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 年级 / 民族的**写法归一**。
 *
 * 解决的是"同一个事实被写成几个不同的值"：`汉` / `汉族` / `汉族 `（尾随空格）
 * 在档案里是三个不同的字符串，于是按民族统计出来的列会被拆成三列；
 * 年级 `2024` 与 `2024级` 同理。这不是显示问题，是**统计口径**问题 ——
 * 界面上看不出来，报表上会多出一行。
 *
 * 归一发生在 `normalizeStudent`（学生对象的唯一构造口，见 schema.js 的说明），
 * 所以**三个入口一次覆盖**：启动时读旧备份、名单导入、档案表单新增。
 * 幂等 —— 归一过的值再归一还是它自己。
 *
 * 两条设计约束：
 *   · **不发明值**。字典里没有的（`穿青人`、`2024-2025`）原样返回，不猜、不改写；
 *     认不出来的那些由数据体检列出来交给人判断，代码不替人做决定。
 *   · 只做**无歧义**的映射。`族` 后缀可有可无是常识（`汉`≡`汉族`），
 *     而 `届` 是**毕业**年份、与 `级`（入学年份）不是一个概念，刻意不转。
 */
import { ETHNICITIES } from '../constants/dict'

/**
 * 所有空白。`\s` 这一族在 JS 里**本来就含全角空格 U+3000**（以及不换行空格
 * U+00A0）—— 中文输入法下敲出来的正是它，肉眼与半角空格毫无区别。
 * 所以别在字符组里再手写一个全角空格 —— 那是把 `\s` 已经含的东西又列了一遍，
 * 而且字面量本身还过不了 eslint 的 no-irregular-whitespace。
 */
const BLANKS = /\s+/g

/** 比较用的键：去空白 + 去掉结尾的「族」 */
/** @param {any} value */
function nationKey(value) {
  return String(value ?? '').replace(BLANKS, '').replace(/族$/, '')
}

/** 键 → 字典里的标准写法（`汉` → `汉族`） */
const NATION_BY_KEY = new Map(ETHNICITIES.map(n => [nationKey(n), n]))

/** 体检用的「标准写法」集合 —— 键表的值就是字典本身，不再抄第二份 */
const NATION_CANON = new Set(NATION_BY_KEY.values())

/**
 * 少数**无歧义**的口语简称。只收这两个：`维族`/`蒙族` 在材料里出现频率高，
 * 且去掉「族」后剩下的字只可能指这一个民族。其余简称一律不收 ——
 * 收错了是静默改数据，比不认识严重得多。
 */
const NATION_ALIASES = { 维: '维吾尔族', 蒙: '蒙古族' }

/**
 * 民族归一：去空白 → 去「族」后缀 → 命中字典就换成标准写法。
 * @param {*} raw
 * @returns {string} 归一后的民族；空值返回空串，字典外的值原样返回（已去空白）
 */
export function normalizeNation(raw) {
  const tidy = String(raw ?? '').replace(BLANKS, '')
  if (!tidy) return ''
  const key = tidy.replace(/族$/, '')
  return NATION_BY_KEY.get(key) || (/** @type {Record<string, string>} */ (NATION_ALIASES))[key] || tidy
}

/**
 * 年级归一：去空白；纯四位年份补成「2024级」（应用自己的写法：
 * `constants/dict.js` 的 GRADES、演示数据、设置页的选项都是这个形式）。
 * 其余写法原样返回 —— `20级`/`2024-2025`/`研一` 各有各的来历，不猜。
 * @param {*} raw
 * @returns {string}
 */
export function normalizeGrade(raw) {
  const tidy = String(raw ?? '').replace(BLANKS, '')
  if (!tidy) return ''
  const m = tidy.match(/^(\d{4})$/)
  return m ? `${m[1]}级` : tidy
}

/**
 * 民族是不是字典里的标准写法（数据体检用；空值不算"不规范"，那是"没填"）。
 *
 * 口径是**逐字对上字典**（去掉空白之后），而不是"能归一成字典里的某个值"——
 * 能归一的写法（`汉`、`维吾尔`）既然归一得了，库里还留着一个，就说明这条数据
 * 绕过了 normalizeStudent（示例数据、手改的 JSON、别处直接 assign），
 * 正是体检该捞的那类。若在这里放行，体检就永远看不见它们了。
 */
/** @param {any} value */
export function isStandardNation(value) {
  const tidy = String(value ?? '').replace(BLANKS, '')
  return !tidy || NATION_CANON.has(tidy)
}

/** 年级的标准写法：四位入学年份 + 「级」。 */
const GRADE_FORM = /^\d{4}级$/

/**
 * 年级是不是应用自己的写法（数据体检用）。
 *
 * 这里量的是**写法**，不是"在不在我带的这几届里"——所以尺子是 `四位年份+级`，
 * **不是** `constants/dict.js` 的 GRADES。GRADES 只有当前在带的几届
 * （2022–2026，明年就得改），拿它当尺子，会把 `2021级` 这种完全正常的老生
 * 全报成"年级不规范"，把体检页变成一份假警报。真要报"这几届里没有他"，
 * 那是另一件事、另一个说法。
 *
 * 因此会被捞出来的是 `2024`（漏了「级」）、`2024-2025`（学年当年级填）这一类。
 */
/** @param {any} value */
export function isStandardGrade(value) {
  const tidy = String(value ?? '').replace(BLANKS, '')
  return !tidy || GRADE_FORM.test(tidy)
}

/**
 * 下拉选项 = 字典 ∪ 数据里已经出现的值。
 *
 * 为什么不直接用字典：字典一定会过期（明年就有新的年级），而**已经存在的值
 * 必须留在选项里** —— 否则编辑一个用旧写法的学生时，下拉会显示成空，
 * 保存就把值抹了。字典在前（标准写法优先），数据里的补在后面。
 *
 * 空值跳过，且**只看有没有内容**（`'  '` 也算空）：下拉里多一个 value 为空串
 * 的 option，选项列表里就会多出一行看不见的空白，点它还选不出东西。
 *
 * @param {string[]} base 字典数组
 * @param {Iterable<string>} values 现有值（可为空/含空串）
 * @returns {string[]} 新数组（不改动 base）
 */
export function optionsWith(base, values) {
  const out = [...base]
  const seen = new Set(out)
  for (const v of values || []) {
    const s = String(v ?? '')
    if (!s.trim() || seen.has(s)) continue
    seen.add(s)
    out.push(s)
  }
  return out
}
