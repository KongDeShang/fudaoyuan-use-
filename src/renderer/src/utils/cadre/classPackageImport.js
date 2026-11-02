/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { getSheet, sheetFieldOptions } from '../dataSheets'
import { getMutationService } from '../../stores/mutation'
import { addAttachmentFile } from '../ebridge'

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
    // G-8：学生去重与 Excel 导入同口径（学号优先、姓名唯一时认人）——
    // 包里的学生换了 id 也不会变成重复学生，而是更新名册里那个人。
    /** @type {Map<string, any>} */
    const byNo = new Map()
    /** @type {Map<string, any[]>} */
    const byName = new Map()
    if (collection === 'students') {
      for (const s of target) {
        if (!s) continue
        const no = String(s.studentNo || '').trim()
        const nm = String(s.name || '').trim()
        if (no && !byNo.has(no)) byNo.set(no, s)
        if (nm) byName.set(nm, [...(byName.get(nm) || []), s])
      }
    }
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
      let id = String(row.id)
      let existing = byId.get(id)
      if (!existing && collection === 'students') {
        const no = String(row.studentNo || '').trim()
        const nm = String(row.name || '').trim()
        if (no) existing = byNo.get(no)
        if (!existing && nm) {
          const hits = byName.get(nm) || []
          if (hits.length === 1) existing = hits[0]
        }
        if (existing) id = String(existing.id)
      }
      // P0-1：operationId 用记录 id 而不是行号——行号一旦是 -1（row 是新对象，
      // indexOf 恒 -1），同批多行共用同一 operationId，applyBatch 会整批拒绝。
      const operationId = `pkg:${packageId}:${collection}:${id}:${existing ? 'u' : 'c'}`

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
  // D-6：建议删除只覆盖「包内声明过的模块」——包没带成绩/综测/党建时，
  // 辅导员端这些模块的一条都不能被建议删除。
  const declaredModules = new Set(Array.isArray(manifest?.moduleList) ? manifest.moduleList : [])
  for (const collection of Object.keys(store)) {
    if (!declaredModules.has(collection)) continue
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

/**
 * X-1：把包里的附件字节落回本机附件库（按 sha256 去重，已有不重传）。
 * 数据记录由 applyClassPackageImport 负责；附件是文件，走附件通道而不是 mutation。
 *
 * @param {Record<string, any>} store
 * @param {any} manifest
 * @param {Record<string, {name?:string, data?:Uint8Array|string}>} attachments
 */
export async function importClassPackageAttachments(store, manifest, attachments = {}) {
  const local = Array.isArray(store.attachments) ? store.attachments : []
  const have = new Set(local.filter((/** @type {any} */ a) => a && a.sha256).map((/** @type {any} */ a) => a.sha256))
  let imported = 0
  for (const item of Array.isArray(manifest?.attachments) ? manifest.attachments : []) {
    const sha = String(item && item.sha256 || '')
    if (!sha || have.has(sha)) continue
    const blob = attachments[sha]
    if (!blob || !blob.data) continue
    const attachmentId = `att-pkg-${sha.slice(0, 12)}`
    const saved = await addAttachmentFile({
      fileId: attachmentId,
      ownerType: String(item.ownerType || ''),
      ownerId: String(item.ownerId || ''),
      name: String(item.name || ''),
      buffer: blob.data
    })
    if (!saved || saved.ok !== true) continue
    local.push({
      id: String(saved.id || attachmentId),
      ownerType: String(item.ownerType || ''),
      ownerId: String(item.ownerId || ''),
      category: String(item.category || 'other'),
      name: String(item.name || ''),
      storedName: String(saved.storedName || ''),
      ext: String(saved.ext || ''),
      bytes: Number(item.size) || 0,
      sha256: sha,
      caption: '',
      sensitive: item.sensitive === true,
      sort: local.length + 1,
      addedAt: new Date().toISOString(),
      addedBy: 'class-package',
      deletedAt: null
    })
    imported += 1
  }
  if (imported) store.markDirty('attachments')
  return { ok: true, imported }
}
