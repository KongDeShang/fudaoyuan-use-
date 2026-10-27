/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { getSheet, sheetFieldOptions } from '../dataSheets'
import { getMutationService } from '../../stores/mutation'

const META_KEYS = new Set(['id', 'createdAt', 'revision'])

/** @param {any} a @param {any} b @returns {boolean} */
function samePlannedValue(a, b) {
  if (a === b) return true
  if (a == null || b == null) return false
  if (typeof a !== 'object' || typeof b !== 'object') return false
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch (_) {
    return false
  }
}

/** @param {string} collection @returns {Set<string>} */
function knownFieldKeys(collection) {
  const sheet = getSheet(collection)
  const options = sheet ? sheetFieldOptions(sheet) : []
  return new Set(options.map(field => String(field.key)))
}

/**
 * 在只读预览中生成班级包导入计划。
 *
 * @param {Record<string, any>} store
 * @param {any} manifest
 * @param {Record<string, any>} modules
 * @param {any} [options]
 */
export function buildClassPackageImport(store, manifest, modules = {}, options = {}) {
  const packageId = String(manifest?.packageId || '')
  const allowedUnknownFields = options.allowedUnknownFields instanceof Set
    ? options.allowedUnknownFields
    : new Set()
  const operations = []
  /** @type {Record<string, any>} */
  const journals = {}
  const modulesPreview = []
  const unknownFields = []
  const studentIds = new Set(
    (Array.isArray(modules.students) ? modules.students : [])
      .map(record => String(record && record.id || ''))
      .filter(Boolean)
  )

  for (const collection of (manifest?.moduleList || [])) {
    const target = Array.isArray(store[collection]) ? store[collection] : []
    const rows = Array.isArray(modules[collection]) ? modules[collection] : []
    const byId = new Map(target.filter(r => r && r.id).map(r => [String(r.id), r]))
    const addedIds = []
    const updated = []
    let added = 0
    let updatedCount = 0
    let skipped = 0

    const studentKnown = collection === 'students' ? knownFieldKeys(collection) : null
    for (const rawRow of rows) {
      const row = collection === 'students' && studentKnown
        ? Object.fromEntries(Object.entries(rawRow || {}).filter(([key]) =>
          META_KEYS.has(key) || String(key).startsWith('cf_') || studentKnown.has(key) || allowedUnknownFields.has(key)
        ))
        : rawRow
      if (!row || !row.id) {
        skipped += 1
        continue
      }
      const id = String(row.id)
      const existing = byId.get(id)
      const index = rows.indexOf(row)
      const operationId = `pkg:${packageId}:${collection}:${index}:${existing ? 'u' : 'c'}`

      if (!existing) {
        operations.push({ type: 'create', collection, record: row, operationId })
        addedIds.push(id)
        added += 1
        continue
      }

      /** @type {Record<string, any>} */
      const patch = {}
      for (const key of new Set([...Object.keys(existing), ...Object.keys(row)])) {
        if (META_KEYS.has(key)) continue
        if (!samePlannedValue(existing[key], row[key])) patch[key] = row[key]
      }
      if (!Object.keys(patch).length) {
        skipped += 1
        continue
      }
      operations.push({
        type: 'update',
        collection,
        id,
        patch,
        expectedRevision: existing.revision,
        operationId
      })
      updated.push({ id, before: JSON.parse(JSON.stringify(existing)) })
      updatedCount += 1
    }

    if (collection === 'students') {
      const known = knownFieldKeys(collection)
      for (const row of rows) {
        if (!row || !row.id) continue
        const fields = Object.keys(row).filter(key =>
          !META_KEYS.has(key) && !known.has(key) && !String(key).startsWith('cf_')
        )
        if (fields.length) {
          unknownFields.push({
            collection,
            recordId: String(row.id),
            name: row.name || '',
            fields
          })
        }
      }
    }

    modulesPreview.push({
      collection,
      added,
      updated: updatedCount,
      skipped,
      records: rows.length
    })
    journals[collection] = { addedIds, updated }
  }

  const packageIds = new Set()
  for (const collection of Object.keys(journals)) {
    for (const record of (Array.isArray(modules[collection]) ? modules[collection] : [])) {
      if (record && record.id) packageIds.add(`${collection}:${record.id}`)
    }
  }
  const suggestedDeletes = []
  for (const collection of Object.keys(store)) {
    if (!Array.isArray(store[collection]) || collection === 'students' || collection === 'alumni') continue
    for (const record of store[collection]) {
      if (!record || !record.id) continue
      const belongsToPackageStudent = record.studentId && studentIds.has(String(record.studentId))
      if (belongsToPackageStudent && !packageIds.has(`${collection}:${record.id}`)) {
        suggestedDeletes.push({
          collection,
          id: record.id,
          name: record.studentName || record.title || record.date || record.id,
          reason: '包内同班学生已无此记录'
        })
      }
    }
  }

  return {
    batchId: `pkg:${packageId}`,
    packageId,
    sourceLabel: `${manifest?.exportedBy || '未知导出人'} · ${manifest?.exportedAt || ''}`,
    operations,
    journals,
    modules: modulesPreview,
    unknownFields,
    suggestedDeletes
  }
}

/**
 * 原子写入班级包；同一 packageId 重放时 operationId 不变，不会重复导入。
 *
 * @param {Record<string, any>} store
 * @param {ReturnType<typeof buildClassPackageImport>} plan
 */
export function applyClassPackageImport(store, plan) {
  if (!plan.operations.length) return { ok: true, changed: false, results: [] }
  const mutation = getMutationService(store)
  return mutation.applyBatch(plan.operations, {
    batchId: plan.batchId,
    reason: `class-package:${plan.packageId}`,
    notifyAudit: false,
    batchJournal: {
      kind: 'class-package',
      label: `班级交接包（${plan.sourceLabel}）`,
      journals: plan.journals
    }
  })
}
