/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 「这次导入覆盖哪一块」——范围（scope）。
 *
 * 成绩是按「谁 + 哪一科 + 哪次考试」认人的，一份文件里可以混着好几个班、好几个
 * 学期，所以它不需要范围。课表不一样：**课表的文件里没有班级和学期**
 * （网格里只有星期与节次），而"这一格里那节课属于哪个班、哪个学期"是**导入者
 * 选的**，不是文件里写着的。于是有了这里：先在对话框里选好班级与学期，
 * 再把这两个值注进每一行。
 *
 * 三件事只在这里各写一遍：
 *   ① **注值**（`applyScope`）—— 每一行都带上本次选的班级/学期；文件里自己
 *      写了这两列、却和本次选的不一致的行**报出来并丢掉**，不硬改也不静默并。
 *   ② **圈范围**（`scopeMatcher`）—— 本次导入允许动到的老记录。课表按学期存
 *      之后，别班、别学期的课**不能参与认人**：同一格的课在不同学期都有，
 *      让它们碰上就会互相覆盖。
 *   ③ **数范围**（`countInScope`）—— 「该学期已有 318 条」那个数，与 ② 用的是
 *      同一套判据（两份判据的下场是预览里说 318、真跑时覆盖了 320）。
 *
 * ── 老记录怎么算 ──
 * 老课表没有 `term` 字段（批次 4 之前根本没有这个概念，见 utils/term.js 的
 * 文件头「读时回落」）。它们的学期靠 `field.effective` 回落 ——
 * 「设置里填的当前学期」优先，设置没填就跟着本次选的那个学期走。**回落的写法
 * 与页面上显示的一致**：页面上算作哪一学期，这里就按哪一学期算。
 */
/** 一行的值：一律按字符串比（表格里 1 与 '1' 是同一回事） */
const text = (/** @type {any} */ v) => String(v ?? '').trim()

/**
 * 一个范围值**印给人看**的写法。
 *
 * 范围里存的是机器用的值（课表的班级名、心理的期次键 '2026-10'），
 * 印出来给人看的可能是另一套（「2026年10月」）—— 两者由声明的 `format` 接上，
 * 三处显示（下拉选项、范围那句话、冲突提示）共用同一个转换，
 * 免得"下拉里写着 2026年10月、报错时却说 2026-10"。
 * 没写 `format` 的表（课表）原样返回，行为与以前逐字相同。
 */
/**
 * @param {any} field
 * @param {any} v
 * @param {any} store
 */
function display (field, v, store) {
  return typeof field?.format === 'function' ? text(field.format(v, store)) : text(v)
}

/**
 * 范围值的**显示名** —— 给下拉的选项用（另两处显示在 `scopeSummary` 与
 * `applyScope` 的冲突提示里，共用上面同一个 `display`）。
 *
 * 不导出这个的话，下拉里排着 `2026-10`、旁边那句话却写着「2026年10月」，
 * 同一个东西两种写法 —— 用户会以为它们不是一回事。
 */
/**
 * @param {any} field
 * @param {any} value
 * @param {any} store
 */
export function scopeLabel (field, value, store) {
  return display(field, value, store)
}

/**
 * 一条记录在这一栏上的值：自己写了就用自己写的，没写就看声明的回落。
 *
 * @param {{key: string, effective?: Function}} field 范围字段声明
 * @param {any} record 记录
 * @param {any} store 数据仓库（回落函数要用 settings）
 * @param {any} values 本次选的值（回落函数也可能用它）
 */
function valueOf (field, record, store, values) {
  const own = text(record?.[field.key])
  if (own) return own
  if (typeof field.effective !== 'function') return ''
  return text(field.effective(record, store, values))
}

/** 必填的范围栏还没选的行数（返回没选的那几个的 label） */
/**
 * @param {any[]} scope
 * @param {any} values
 */
export function scopeMissing (scope, values) {
  return (scope || [])
    .filter(f => f.required && !text(values?.[f.key]))
    .map(f => f.label || f.key)
}

/** 给人看的范围描述：「计算机1班 · 2025-2026学年第一学期」 */
/**
 * @param {any[]} scope
 * @param {any} values
 * @param {any} store
 */
export function scopeSummary (scope, values, store) {
  return (scope || [])
    .map(f => (text(values?.[f.key]) ? display(f, values[f.key], store) : `（未选${f.label || f.key}）`))
    .join(' · ')
}

/**
 * 本次导入允许动到的老记录 —— 给 mergeRows 的 `inScope` 用。
 *
 * 范围没选全时返回 `() => false`：一条老记录都不参与认人。这样最坏的结果是
 * "新记录多了一条"（用户删得掉），而不是"把别班的课覆盖了"（用户看不出来）。
 * 对话框本会在范围没选全时挡住下一步，这里是第二道。
 */
/**
 * @param {any[]} scope
 * @param {any} values
 * @param {any} store
 */
export function scopeMatcher (scope, values, store) {
  // scope 的元素可能是**字符串**（只给字段名）也可能是 `{key,label}`（带中文名）——
  // 统一归一成对象再往下用，免得后面每处都判一次（那正是类型检查报出来的形状问题）。
  // 外面那层类型标注是必须的：`[spec, text(…)]` 这种数组字面量会被推成**异构数组**
  // `Array<{key}|string>`，于是下面解构出来的 `f` 又变回联合 —— 白归一了。
  /** @type {Array<[{key:string, label?:string}, string]>} */
  const pairs = (scope || []).map(f => {
    const spec = typeof f === 'string' ? { key: f } : f
    return [spec, text(values?.[spec.key])]
  })
  if (!pairs.length || pairs.some(([, v]) => !v)) return () => false
  return (/** @type {any} */ record) => pairs.every(([f, v]) => valueOf(f, record, store, values) === v)
}

/** 范围内已有的条数 —— 预览里「该学期已有 N 条」那个数 */
/**
 * @param {any[]} records
 * @param {any[]} scope
 * @param {any} values
 * @param {any} store
 */
export function countInScope (records, scope, values, store) {
  const hit = scopeMatcher(scope, values, store)
  return (records || []).filter(r => hit(r)).length
}

/**
 * 把本次选的范围注进每一行。
 *
 * 文件里自己带了这一栏、而且和本次选的不一致时，**丢掉这一行并说明原因**。
 * 理由：课表的长表导出里确实有「班级」「学期」两列，一份文件里混着几个班；
 * 若让文件里的值说了算，"选了 A 班"就会变成"悄悄把 3 个班的课都写了"；
 * 若让选择说了算，"混着几个班的文件"会被整份算成 A 班 —— 两种都是静默改数据。
 * 只有把不一致的行点出来，用户才知道该拆成几份文件、还是一份一份导。
 *
 * @param {any[]} rows 已映射成字段名的行
 * @param {number[]} lines 与 rows 一一对应的文件行号
 * @param {{key: string, label?: string}[]} scope 范围声明
 * @param {any} values 本次选的值
 * @param {any} [store] 数据仓库（`field.format` 要用 settings 才转得出显示名）
 * @returns {{rows: Object[], lines: number[], errors: {line: number, reason: string}[]}}
 */
export function applyScope (rows, lines, scope, values, store) {
  const out = /** @type {{rows: any[], lines: any[], errors: any[]}} */ ({ rows: [], lines: [], errors: [] })
  // scope 的元素可能是**字符串**（只给字段名）也可能是 `{key,label}`（带中文名）——
  // 统一归一成对象再往下用，免得后面每处都判一次（那正是类型检查报出来的形状问题）。
  // 外面那层类型标注是必须的：`[spec, text(…)]` 这种数组字面量会被推成**异构数组**
  // `Array<{key}|string>`，于是下面解构出来的 `f` 又变回联合 —— 白归一了。
  /** @type {Array<[{key:string, label?:string}, string]>} */
  const pairs = (scope || []).map(f => {
    const spec = typeof f === 'string' ? { key: f } : f
    return [spec, text(values?.[spec.key])]
  })

  ;(rows || []).forEach((row, i) => {
    const line = lines?.[i] ?? i + 2
    const next = { ...row }
    for (const [f, v] of pairs) {
      const own = text(row?.[f.key])
      if (own && v && own !== v) {
        out.errors.push({
          line,
          reason: `文件里这一行的「${f.label || f.key}」是「${display(f, own, store)}」，`
            + `与本次选的「${display(f, v, store)}」不一致`
        })
        return
      }
      if (v) next[f.key] = v
    }
    out.rows.push(next)
    out.lines.push(line)
  })

  return out
}

/**
 * 范围的候选项。
 *
 * 选项由**声明**给（`field.options(store)`），不在这里现编：
 * 「哪些班级算我的班」与「哪些学期选得出来」各有自己的口径，
 * 抄第二份的下场是导入的范围与页面上的下拉不是同一批值。
 */
/**
 * @param {any[]} scope
 * @param {any} store
 */
export function scopeOptions (scope, store) {
  /** @type {Record<string, any>} */
  const out = {}
  for (const f of scope || []) {
    out[f.key] = typeof f.options === 'function' ? f.options(store) || [] : []
  }
  return out
}
