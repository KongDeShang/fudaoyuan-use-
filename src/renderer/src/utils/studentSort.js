/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/** 学生学号；兼容旧备份里的 student_no。 */
export function studentNoOf(/** @type {any} */ student) {
  return String(student?.studentNo ?? student?.student_no ?? '').trim()
}

/** @param {any} student */
function studentNameOf(student) {
  return String(student?.name ?? '').trim()
}

/** @param {any} a @param {any} b */
function compareStudentNo(a, b) {
  const A = a.match(/\d+|\D+/g) || []
  const B = b.match(/\d+|\D+/g) || []
  const len = Math.max(A.length, B.length)
  for (let i = 0; i < len; i++) {
    const x = A[i]
    const y = B[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const xn = /^\d/.test(x)
    const yn = /^\d/.test(y)
    if (xn !== yn) return xn ? -1 : 1
    if (xn) {
      const byValue = Number(x) - Number(y)
      if (byValue) return byValue < 0 ? -1 : 1
      if (x.length !== y.length) return x.length - y.length
    } else {
      const byText = x.localeCompare(y, 'zh-CN')
      if (byText) return byText < 0 ? -1 : 1
    }
  }
  return 0
}

/**
 * 学生默认排序：学号自然序升序，缺失学号的垫底。
 *
 * 学号可能带字母或前导零；纯数字学号先于带字母学号，
 * 两边都是数字时按数值比较，其余按数字/字母分段自然序比较。
 */
export function compareStudentsByNo(/** @type {any} */ a, /** @type {any} */ b) {
  const an = studentNoOf(a)
  const bn = studentNoOf(b)
  if (!an && bn) return 1
  if (an && !bn) return -1
  if (an && bn) {
    const ad = /^\d+$/.test(an)
    const bd = /^\d+$/.test(bn)
    let byNo
    if (ad !== bd) {
      byNo = ad ? -1 : 1
    } else if (ad) {
      const na = an.replace(/^0+/, '') || '0'
      const nb = bn.replace(/^0+/, '') || '0'
      byNo = na.length - nb.length || na.localeCompare(nb)
    } else {
      byNo = compareStudentNo(an, bn)
    }
    if (byNo) return byNo
  }

  const byName = studentNameOf(a).localeCompare(studentNameOf(b), 'zh-CN')
  if (byName) return byName
  return String(a?.id ?? '').localeCompare(String(b?.id ?? ''), 'zh-CN')
}

/** 返回排好序的新数组，不修改 store 或调用方持有的原数组。 */
export function sortStudentsByNo(/** @type {any} */ students) {
  return [...(Array.isArray(students) ? students : [])].sort(compareStudentsByNo)
}

/**
 * 只有姓名、没有学生对象时，用花名册里的学号排序。
 * 不在花名册里的姓名统一垫底，并保持确定的姓名顺序。
 */
export function sortStudentNamesByNo(/** @type {any} */ students, /** @type {any} */ names) {
  const byName = new Map()
  for (const student of students || []) {
    const name = studentNameOf(student)
    if (name && !byName.has(name)) byName.set(name, student)
  }
  return [...new Set((names || []).map((/** @type {any} */ name) => String(name ?? '').trim()).filter(Boolean))]
    .sort((a, b) => compareStudentsByNo(byName.get(a) || { name: a }, byName.get(b) || { name: b }))
}
