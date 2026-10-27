/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { getMutationService } from '../stores/mutation'

/**
 * 重复学生：识别与合并。
 *
 * 先只处理“能明确判定”的重复：
 *   · 学号相同（非空）；
 *   · 姓名 + 班级完全相同。
 *
 * 合并只做三件事，且全部先算后写：
 *   1. 给主档案补空字段，不覆盖已有值；
 *   2. 把带 studentId 的关联记录改到主档案；
 *   3. 删除重复档案，留下完整快照给 restoreMerge。
 *
 * 姓名相同但 studentId 为空的记录不进自动合并：那可能是同名同班的两名
 * 学生，宁可留给人工核对。返回结果里如实报告“未自动关联”的条数。
 */

export const MERGE_RELATED_COLLECTIONS = [
  'talks', 'attendance', 'focus', 'psych', 'warnhelp', 'pcontact', 'discipline',
  'honor', 'finance', 'party', 'org', 'graduate', 'safety', 'leave', 'stay',
  'scores', 'zongce', 'comp_awards', 'comp_works'
]

function clone(/** @type {any} */ value) {
  try { return JSON.parse(JSON.stringify(value)) } catch (_) { return { ...value } }
}

function text(/** @type {any} */ value) {
  return String(value == null ? '' : value).trim()
}

/** 只收有 id 的学生，避免把空行/临时对象当成可合并档案。 */
function valid(/** @type {any} */ student) {
  return student && typeof student === 'object' && text(student.id)
}

/**
 * 找到可处理的重复组。
 * @param {Record<string, any>} store
 * @returns {Array<{key:string,label:string,students:object[]}>}
 */
export function duplicateStudentGroups(store) {
  const students = (Array.isArray(store?.students) ? store.students : []).filter(valid)
  const seenGroup = new Set()
  /** @type {any[]} */
  const groups = []
  const add = (/** @type {any} */ key, /** @type {any} */ label, /** @type {any} */ map) => {
    for (const [groupKey, list] of map) {
      if (list.length < 2) continue
      const ids = list.map((/** @type {any} */ s) => s.id).sort().join(',')
      if (seenGroup.has(ids)) continue
      seenGroup.add(ids)
      groups.push({ key: `${key}:${groupKey}`, label, students: list.slice() })
    }
  }
  const byNo = new Map()
  const byNameClass = new Map()
  for (const s of students) {
    const no = text(s.studentNo)
    if (no) {
      if (!byNo.has(no)) byNo.set(no, [])
      byNo.get(no).push(s)
    }
    const name = text(s.name)
    if (name) {
      const key = `${name} · ${text(s.class) || '未分班'}`
      if (!byNameClass.has(key)) byNameClass.set(key, [])
      byNameClass.get(key).push(s)
    }
  }
  add('studentNo', '学号重复', byNo)
  add('nameClass', '同名同班重复', byNameClass)
  return groups
}

/**
 * 先算合并计划，不改任何数据。
 * @param {Record<string, any>} store
 * @param {string} primaryId
 * @param {string[]} duplicateIds
 */
export function buildStudentMergePlan(store, primaryId, duplicateIds) {
  const students = Array.isArray(store?.students) ? store.students : []
  const primary = students.find(s => s && s.id === primaryId)
  const duplicates = students.filter(s => s && duplicateIds.includes(s.id) && s.id !== primaryId)
  if (!primary) return { ok: false, reason: '主档案不存在' }
  if (!duplicates.length) return { ok: false, reason: '没有可合并的重复档案' }

  const primaryAfter = { ...primary }
  for (const dup of duplicates) {
    for (const [key, value] of Object.entries(dup)) {
      if (['id', 'createdAt', 'updatedAt'].includes(key)) continue
      if (!text(primaryAfter[key]) && text(value)) primaryAfter[key] = value
    }
  }

  const related = []
  let reassigned = 0
  let ambiguous = 0
  for (const collection of MERGE_RELATED_COLLECTIONS) {
    const list = Array.isArray(store?.[collection]) ? store[collection] : []
    const before = []
    for (const record of list) {
      if (!record || !record.id) continue
      const ownerId = text(record.studentId)
      if (ownerId && duplicateIds.includes(ownerId)) {
        const after = { ...clone(record), studentId: primaryId }
        if (text(primary.name)) after.studentName = primary.name
        before.push({ id: record.id, before: clone(record), after })
        reassigned += 1
      } else if (!ownerId && text(record.studentName)) {
        const matched = duplicates.find(d => text(d.name) === text(record.studentName))
        if (matched) ambiguous += 1
      }
    }
    if (before.length) related.push({ collection, records: before })
  }

  return {
    ok: true,
    primary: clone(primary),
    primaryAfter,
    duplicates: duplicates.map(clone),
    related,
    reassigned,
    ambiguous
  }
}

/**
 * 应用计划。所有写入都来自 buildStudentMergePlan 的预演结果。
 * @param {Record<string, any>} store
 * @param {ReturnType<typeof buildStudentMergePlan>} plan
 */
export function applyStudentMergePlan(store, plan) {
  if (!plan || !plan.ok) return { ok: false, reason: (plan && plan.reason) || '合并计划无效' }
  const primary = (store.students || []).find((/** @type {any} */ s) => s && s.id === plan.primary.id)
  if (!primary) return { ok: false, reason: '主档案已不存在' }

  const before = {
    primary: clone(primary),
    students: (store.students || []).map(clone),
    related: plan.related
  }

  const mutation = getMutationService(store)
  /** @type {Array<Record<string, any>>} */
  const operations = [{
    type: 'update',
    collection: 'students',
    id: primary.id,
    patch: plan.primaryAfter,
    expectedRevision: primary.revision
  }]
  for (const group of /** @type {any[]} */ (plan.related)) {
    const list = Array.isArray(store[group.collection]) ? store[group.collection] : []
    for (const item of group.records) {
      const rec = list.find((/** @type {any} */ r) => r && r.id === item.id)
      if (rec && item.after) {
        operations.push({
          type: 'update',
          collection: group.collection,
          id: rec.id,
          patch: item.after,
          expectedRevision: rec.revision
        })
      }
    }
  }

  for (const duplicate of /** @type {any[]} */ (plan.duplicates)) {
    const current = (store.students || []).find((/** @type {any} */ s) => s && s.id === duplicate.id)
    if (!current) continue
    operations.push({
      type: 'delete',
      collection: 'students',
      id: current.id,
      expectedRevision: current.revision
    })
  }
  const applied = mutation.applyBatch(operations, { notifyAudit: false, reason: 'students:merge' })
  if (!applied.ok) return { ok: false, reason: applied.conflict?.message || '合并写入失败' }
  return { ok: true, before, reassigned: plan.reassigned, ambiguous: plan.ambiguous }
}
