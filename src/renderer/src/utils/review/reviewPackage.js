/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 评议包（§8.8）的纯生成逻辑：CSV 注入防护、固定目录映射、说明与缺失清单。
 *
 * 只算「包该长什么样」，不碰文件系统；主进程负责读文件与打 ZIP（见 attachmentsIpc）。
 */

import { missingCategories } from '../attachments/policy'
import { linkedRecords } from '../reviewRounds'

/**
 * CSV 单元格防护：以 `= + - @ \t \r` 开头的值会被 Excel 当作公式，前缀 `'` 中和；
 * 含逗号/换行/引号的值按 RFC4180 包双引号。
 * @param {any} value
 */
export function csvCell(value) {
  let s = String(value == null ? '' : value)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`
  return s
}

/** @param {string[]} cells */
export function csvLine(cells) {
  return cells.map(csvCell).join(',')
}

/** 评议批次材料分类 → 包内固定目录（§8.8）。不在表内的按「其他」处理。 */
/** @param {string} category */
export function reviewMaterialDir(category) {
  const c = String(category || '')
  if (c === 'reviewPhoto') return '03-现场照片'
  if (c === 'committeeSheet' || c === 'reviewRecord') return '02-评议表'
  if (c === 'publicity' || c === 'other') return '04-结果公示'
  return '04-结果公示'
}

/** @param {any} store @param {any} round @param {any[]} [participants] */
function recordsOfStudent(store, round, participants) {
  const linked = linkedRecords(store, round.id)
  const map = new Map()
  for (const r of linked) {
    const key = String(r.studentId || r.studentName || '')
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(r)
  }
  return (participants || round.participants || []).map((/** @type {any} */ p) => {
    const key = String(p.studentId || p.name || '')
    const records = map.get(key) || []
    const complete = records.filter((/** @type {any} */ r) => {
      const items = (store.attachments || []).filter((/** @type {any} */ a) =>
        a && !a.deletedAt && a.ownerType === r._collection && a.ownerId === r.id)
      return missingCategories(r._collection, items).length === 0
    }).length
    return {
      participant: p,
      records,
      material: records.length ? `${complete}/${records.length}` : '无'
    }
  })
}

/**
 * 01-评议结果.csv（学号/姓名/班级/参与状态/决策/结果说明/关联记录/材料完整度）。
 * @param {any} store
 * @param {any} round
 */
export function buildResultCsv(store, round) {
  const header = ['学号', '姓名', '班级', '参与状态', '决策', '结果说明', '关联记录', '材料完整度']
  const rows = recordsOfStudent(store, round).map((/** @type {{participant:any, records:any[], material:string}} */ { participant, records, material }) => [
    participant.studentNo || '',
    participant.name || '',
    participant.className || round.className || '',
    participant.status || '参加',
    participant.decision || '',
    participant.result || '',
    records.map((/** @type {any} */ r) => r.title || r.type || r.stage || '记录').join('、'),
    material
  ])
  return [csvLine(header), ...rows.map(csvLine)].join('\r\n')
}

/** 00-说明.json（评议元数据 + 参与学生 + 关联记录 + 材料清单）。 */
/** @param {any} store @param {any} round */
export function buildReadme(store, round) {
  return {
    format: 'edu-workbench-review-package',
    version: 1,
    title: round.title || '',
    reviewType: round.reviewType || (round.module === 'finance' ? '资助' : '评优'),
    module: round.module || '',
    className: round.className || '',
    term: round.term || '',
    reviewDate: round.reviewDate || '',
    status: round.status || 'draft',
    committeeMembers: round.committeeMembers || [],
    participants: recordsOfStudent(store, round),
    notes: round.notes || '',
    resultSummary: round.resultSummary || '',
    publicityDate: round.publicityDate || ''
  }
}

/** 06-缺失清单.txt。 */
/** @param {any} store @param {any} round */
export function buildMissingText(store, round) {
  const lines = ['评议包缺失清单', '']
  const batchItems = (store.attachments || []).filter((/** @type {any} */ a) =>
    a && !a.deletedAt && a.ownerType === 'reviewRound' && a.ownerId === round.id)
  const batchMissing = missingCategories('reviewRound', batchItems)
  lines.push(`[批次材料] ${batchMissing.length ? batchMissing.map(m => m.label).join('、') : '完整'}`)
  for (const { participant, records, material } of recordsOfStudent(store, round)) {
    const name = participant.name || '未填学生'
    /** @type {string[]} */
    const missing = []
    for (const r of records) {
      const items = (store.attachments || []).filter((/** @type {any} */ a) =>
        a && !a.deletedAt && a.ownerType === r._collection && a.ownerId === r.id)
      missingCategories(r._collection, items).forEach(m => missing.push(`${r.title || r.type || r.stage || '记录'}:缺${m.label}`))
    }
    lines.push(`[${name}] ${material === '无' ? '未关联记录' : (missing.length ? missing.join('；') : '材料完整')}`)
  }
  return lines.join('\n')
}

/**
 * 评议包计划：返回说明、CSV、缺失清单、材料条目（带固定目录）与预览计数。
 * @param {any} store
 * @param {any} round
 */
export function buildReviewPackagePlan(store, round) {
  const entries = (store.attachments || [])
    .filter((/** @type {any} */ a) => a && !a.deletedAt && a.ownerType === 'reviewRound' && a.ownerId === round.id)
    .map((/** @type {any} */ a) => ({
      ownerType: a.ownerType,
      ownerId: a.ownerId,
      storedName: a.storedName,
      name: a.name,
      category: a.category || '',
      dir: reviewMaterialDir(a.category)
    }))
  const participants = recordsOfStudent(store, round)
  const preview = {
    participants: participants.length,
    linkedRecords: participants.reduce((/** @type {number} */ n, /** @type {any} */ p) => n + p.records.length, 0),
    materials: entries.length,
    missingBatch: missingCategories('reviewRound', entries).map(m => m.label)
  }
  return {
    readme: buildReadme(store, round),
    csv: buildResultCsv(store, round),
    missingText: buildMissingText(store, round),
    entries,
    preview
  }
}
