/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 学生关联记录的索引（评审 2.3c）。
 *
 * 学生列表卡片反复问两个问题：「这个人的关注等级是什么」「这个人有没有心理危机」。
 * 判断的前提是"某条记录属于这个学生"，判据是 **studentId 相同 或 studentName 相同**。
 * 原先每张卡、每渲染一帧都拿这两个条件去 find/some 全表：几十张卡 × 几百条记录，
 * 一帧就是几万次比较。
 *
 * 这里把两种语义各做一个索引，**与 Array.find / Array.some 逐字等价**：
 *   · buildFirstMatchIndex —— 「第一条命中的记录」（find 的语义）；
 *   · buildFlagIndex      —— 「有没有任何一条命中的记录」（some 的语义）。
 *
 * 为什么 firstMatch 不做成「id→记录」「name→记录」两张表再各取一条：find 扫的是
 * **数组顺序**，要的是"id 命中"与"name 命中"里**下标更靠前**的那条。两张表各取一条
 * 再拼，会在「A 记录按名字命中、B 记录按 id 命中、且 A 在 B 前」时给出 B —— 那是错的。
 * 所以这里记的**下标**，比较下标取最小。tests/studentIndex.test.js 专门钉了这种情况。
 */

/** 取键：空值不算命中（否则"没有 id"的记录会匹配所有"没有 id"的学生） */
/** @param {any} v */
const pick = (v) => (v == null || v === '') ? '' : String(v)

/**
 * 「第一条命中」索引。
 * @param {Array<any>} records
 * @param {{idOf?:Function, nameOf?:Function}} keyOf
 * @returns {{records:Array<any>, lookup:(student:any)=>object|null}}
 */
/**
 * 「第一条命中」索引：idOf / nameOf 都可缺省（见 buildFlagIndex 的说明）。
 * @param {Array<any>} records
 * @param {{idOf?:Function, nameOf?:Function}} [keyOf]
 * @returns {{records:Array<any>, lookup:(student:any)=>object|null}}
 */
export function buildFirstMatchIndex(records, { idOf, nameOf } = {}) {
  const list = Array.isArray(records) ? records : []
  const byId = new Map()
  const byName = new Map()
  for (let i = 0; i < list.length; i++) {
    const id = pick(idOf ? idOf(list[i]) : null)
    if (id && !byId.has(id)) byId.set(id, i)      // 只记第一条：find 返回的就是第一条
    const name = pick(nameOf ? nameOf(list[i]) : null)
    if (name && !byName.has(name)) byName.set(name, i)
  }
  return {
    records: list,
    lookup(/** @type {any} */ student) {
      if (!student) return null
      const a = byId.get(pick(student.id))
      const b = byName.get(pick(student.name))
      const i = a == null ? b : (b == null ? a : Math.min(a, b))
      return i == null ? null : list[i]
    }
  }
}

/**
 * 「有没有任何一条命中」索引。
 * 与 some 等价：只要**任意**一条命中的记录满足 where 就算有（不是只看第一条）。
 * 「取键」那组函数**是可缺省的**（签名里是 `= {}`）：idOf/nameOf 不给就等于这一路不认，
 * where 不给就等于所有记录都算命中 —— 与 some 的语义一致。
 *
 * @param {Array<any>} records
 * @param {{idOf?:Function, nameOf?:Function, where?:Function}} [keyOf]
 * @returns {{has:(student:any)=>boolean}}
 */
export function buildFlagIndex(records, { idOf, nameOf, where } = {}) {
  const list = Array.isArray(records) ? records : []
  const ids = new Set()
  const names = new Set()
  for (const r of list) {
    if (typeof where === 'function' && !where(r)) continue
    const id = pick(idOf ? idOf(r) : null)
    if (id) ids.add(id)
    const name = pick(nameOf ? nameOf(r) : null)
    if (name) names.add(name)
  }
  return {
    has(/** @type {any} */ student) {
      if (!student) return false
      const id = pick(student.id)
      if (id && ids.has(id)) return true
      const name = pick(student.name)
      return !!(name && names.has(name))
    }
  }
}
