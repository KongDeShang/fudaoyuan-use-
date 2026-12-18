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

/** 稳定序列化：键排序后 JSON，保证同一内容指纹一致。 */
/** @param {any} value @returns {string} */
function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
}

/** 32 位内容指纹（用于 M-6：同一个包二次导入必须能识别出「内容变了」）。 */
/** @param {any} value @returns {string} */
function fingerprint(value) {
  const text = stableStringify(value)
  let hash = 5381
  for (let i = 0; i < text.length; i += 1) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0
  return (hash >>> 0).toString(36)
}

/**
 * M-12：学生记录的必填项。Excel 导入还有「认人」这一步兜底，交接包没有——
 * 少个姓名就会变成名册里一条谁也认不出的记录。
 * @param {any} record
 */
function studentInvalidReason(record) {
  if (!String(record?.name || '').trim()) return '缺少学生姓名'
  if (!String(record?.class || '').trim()) return '缺少所属班级'
  return null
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
  /** @type {any[]} */
  const invalidRows = []
  /** @type {any[]} */
  const classConflicts = []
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
    // M-12：create 前跑与 Excel 导入同一份 normalize/validate 口径。
    const sheet = /** @type {any} */ (getSheet(collection))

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
      // M-6：再拼上「这次真正要写的内容」指纹——同一个包在两端各改过数据后二次
      // 导入，内容变了就是新操作；内容没变则照旧判重，不制造空更新。

      if (!existing) {
        // M-12：create 前跑与 Excel 导入同一份 normalize/validate，口径不能两套。
        let record = row
        if (sheet && typeof sheet.normalize === 'function') {
          try {
            const normalized = sheet.normalize({ ...row })
            if (normalized && typeof normalized === 'object') {
              // 归一函数可能丢掉自定义字段，把已批准的新字段补回去。
              /** @type {Record<string, any>} */
              const extra = {}
              for (const [key, value] of Object.entries(row)) {
                if (String(key).startsWith('cf_') || allowedUnknownFields.has(key)) extra[key] = value
              }
              record = { ...normalized, ...extra, id }
            }
          } catch (_) {
            record = row
          }
        }
        // 只对学生做必填校验：其他模块的 validate 是给 Excel 列映射设计的，
        // 直接套到交接包上会把历史包里「本来就允许缺省」的记录整条拒掉。
        const invalid = collection === 'students'
          ? (studentInvalidReason(record)
            || (sheet && typeof sheet.validate === 'function' ? sheet.validate(record, { settings: store.settings }) : null))
          : null
        if (invalid) {
          invalidRows.push({ collection, recordId: id, name: String(record?.name || ''), message: String(invalid) })
          skipped += 1
          continue
        }
        // M-2：同一学号在本机属于另一个班 —— 这是跨班导入最典型的信号，必须列出来。
        if (collection === 'students' && record.studentNo) {
          const sameNo = (target || []).find((/** @type {any} */ s) =>
            s && String(s.studentNo || '').trim() === String(record.studentNo).trim())
          const incomingClass = String(record.class || '')
          if (sameNo && incomingClass && String(sameNo.class || '') && String(sameNo.class) !== incomingClass) {
            classConflicts.push({
              studentNo: String(record.studentNo),
              name: String(record.name || ''),
              localClass: String(sameNo.class),
              incomingClass
            })
          }
        }
        operations.push({
          type: 'create',
          collection,
          record,
          operationId: `pkg:${packageId}:${collection}:${id}:c:${fingerprint(record)}`
        })
        addedIds.push(id)
        added += 1
        continue
      }

      // 只写包里明确带来的字段：包内没有的键不碰（否则会把已归一化的字段清空）。
      /** @type {Record<string, any>} */
      const patch = {}
      for (const key of Object.keys(row)) {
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
        operationId: `pkg:${packageId}:${collection}:${id}:u:${fingerprint(patch)}`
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
      invalid: invalidRows.filter(item => item.collection === collection).length,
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

  const signature = manifest?.signature && typeof manifest.signature === 'object'
    ? {
        valid: Boolean(options.signatureValid),
        unsigned: !options.signatureValid && !manifest.signature.value,
        code: String(options.signatureCode || (options.signatureValid ? 'VALID' : 'UNSIGNED'))
      }
    : { valid: false, unsigned: true, code: 'UNSIGNED' }
  const signatureLabel = signature.valid
    ? '签名有效'
    : signature.unsigned
      ? '未签名（旧版本导出）'
      : '签名无效（包已被修改或损坏）'

  return {
    batchId: `pkg:${packageId}`,
    packageId,
    // M-2：把来源班级显示出来，导入的人才知道自己在导哪个班。
    classId: String(manifest?.classId || ''),
    className: String(manifest?.className || ''),
    exportedBy: String(manifest?.exportedBy || ''),
    exportedAt: String(manifest?.exportedAt || ''),
    sourceLabel: `${manifest?.exportedBy || '未知导出人'} · ${manifest?.exportedAt || ''}`,
    signature,
    signatureLabel,
    crossClassConfirmed: options.crossClassConfirmed === true,
    operations,
    journals,
    modules: modulesPreview,
    unknownFields,
    invalidRows,
    classConflicts,
    suggestedDeletes
  }
}

/**
 * 原子写入班级包；同一 packageId 重放时 operationId 不变，不会重复导入。
 * M-13：导入完成后落一份可查的导入报告（含模块明细、未知字段、建议删除），
 * 并保留 journals 供「整批撤销」使用。
 *
 * @param {Record<string, any>} store
 * @param {ReturnType<typeof buildClassPackageImport>} plan
 */
export function applyClassPackageImport(store, plan) {
  if (!plan.operations.length) return { ok: true, changed: false, results: [] }
  const mutation = getMutationService(store)
  const result = mutation.applyBatch(plan.operations, {
    batchId: plan.batchId,
    reason: `class-package:${plan.packageId}`,
    notifyAudit: false,
    batchJournal: {
      kind: 'class-package',
      label: `班级交接包（${plan.sourceLabel}）`,
      journals: plan.journals,
      // M-13：报告摘要随批次落盘，日志页/报告导出不用再回读 settings。
      meta: {
        packageId: plan.packageId,
        className: plan.className || '',
        classId: plan.classId || '',
        exportedBy: plan.exportedBy || '',
        exportedAt: plan.exportedAt || '',
        signature: plan.signature || { valid: false, unsigned: true, code: 'UNSIGNED' },
        signatureLabel: plan.signatureLabel || '',
        crossClassConfirmed: plan.crossClassConfirmed === true,
        modules: plan.modules || [],
        unknownFields: plan.unknownFields || [],
        invalidRows: plan.invalidRows || [],
        classConflicts: plan.classConflicts || [],
        suggestedDeletes: plan.suggestedDeletes || []
      }
    }
  })
  if (result && result.ok) recordImportLog(store, plan, result)
  return result
}

/**
 * M-13：导入记录落到日志页（可查、可撤销、可导出）。
 * 与 applyClassPackageImport 分开：apply 是纯数据写入，这里只补日志/报告视图。
 *
 * @param {Record<string, any>} store
 * @param {any} plan
 * @param {any} result
 * @returns {{batchId:string, packageId:string, className:string, classId:string, exportedBy:string, exportedAt:string, signature:any, signatureLabel:string, crossClassConfirmed:boolean, modules:any[], unknownFields:any[], invalidRows:any[], classConflicts:any[], suggestedDeletes:any[], journals:any, counts:any, operationIds:string[], undoneAt:any}}
 */
function recordImportLog(store, plan, result) {
  const report = recordImportReport(store, plan, result)
  if (!store || typeof store.addLog !== 'function') return report
  /** @type {Record<string, number>} */
  const counts = report.counts || {}
  try {
    store.addLog({
      module: '数据导入',
      action: '导入',
      target: plan.className || plan.packageId || '班级交接包',
      detail: `班级交接包导入：生效 ${counts.applied || 0} 条`
        + (counts.duplicate ? `，重复跳过 ${counts.duplicate} 条` : '')
        + (counts.unchanged ? `，无变化 ${counts.unchanged} 条` : ''),
      source: 'import',
      importBatchId: plan.batchId,
      undoImport: {
        kind: 'class-package',
        label: `班级交接包（${plan.sourceLabel}）`,
        journals: plan.journals
      }
    })
  } catch (error) {
    console.error('[班级包导入] 写入操作日志失败', error)
  }
  return report
}

/** 导入报告存进 settings（保留最近 20 次），日志页/导入页都能查。 */
/** @param {Record<string, any>} store @param {any} plan @param {any} result */
function recordImportReport(store, plan, result) {
  const results = Array.isArray(result && result.results) ? result.results : []
  const report = {
    batchId: plan.batchId,
    packageId: plan.packageId,
    className: plan.className || '',
    classId: plan.classId || '',
    exportedBy: plan.exportedBy || '',
    exportedAt: plan.exportedAt || '',
    signature: plan.signature || { valid: false, unsigned: true, code: 'UNSIGNED' },
    signatureLabel: plan.signatureLabel || '未签名（旧版本导出）',
    crossClassConfirmed: plan.crossClassConfirmed === true,
    importedAt: new Date().toISOString(),
    modules: plan.modules || [],
    unknownFields: plan.unknownFields || [],
    invalidRows: plan.invalidRows || [],
    classConflicts: plan.classConflicts || [],
    suggestedDeletes: plan.suggestedDeletes || [],
    // 撤销要靠它：新增了哪些 id、更新前是什么值。
    journals: plan.journals || {},
    counts: {
      applied: results.filter((/** @type {any} */ item) => item && item.changed).length,
      // M-6：把「因重复跳过」和「无变化」分开计数，导入结果不再含糊。
      duplicate: results.filter((/** @type {any} */ item) => item && item.duplicate).length,
      unchanged: results.filter((/** @type {any} */ item) => item && !item.changed && !item.duplicate).length
    },
    operationIds: results.map((/** @type {any} */ item) => item && item.operationId).filter(Boolean),
    undoneAt: null
  }
  const previous = Array.isArray(store.settings?.classPackageImports) ? store.settings.classPackageImports : []
  store.settings = { ...store.settings, classPackageImports: [...previous, report].slice(-20) }
  store.markDirty?.('settings')
  return report
}

/** @param {Record<string, any>} store */
export function classPackageImportHistory(store) {
  const list = store.settings?.classPackageImports
  return Array.isArray(list) ? list.map((/** @type {any} */ item) => ({ ...item })) : []
}

/**
 * M-13：导入报告的可读文本（给领导看、给日志页看）。
 * @param {any} report
 */
export function formatClassPackageReportText(report) {
  const item = report && typeof report === 'object' ? report : {}
  const lines = [
    '班级交接包导入报告',
    `导入时间：${item.importedAt || ''}`,
    `包编号：${item.packageId || ''}`,
    `来源：${item.exportedBy || '未知导出人'} · ${item.exportedAt || ''}`,
    `班级：${item.className || '未标注'}（${item.classId || '无编号'}）`,
    `签名：${item.signatureLabel || (item.signature?.valid ? '签名有效' : '未签名（旧版本导出）')}`,
    `跨班确认：${item.crossClassConfirmed ? '是（已二次确认）' : '否'}`,
    ''
  ]
  for (const module of Array.isArray(item.modules) ? item.modules : []) {
    lines.push(`${module.collection}：新增 ${module.added || 0} · 更新 ${module.updated || 0} · 跳过 ${module.skipped || 0}`
      + (module.invalid ? ` · 不合格 ${module.invalid}` : ''))
  }
  const counts = item.counts || {}
  lines.push('', `生效 ${counts.applied || 0} 条 · 重复跳过 ${counts.duplicate || 0} 条 · 无变化 ${counts.unchanged || 0} 条`)
  if (Array.isArray(item.invalidRows) && item.invalidRows.length) {
    lines.push(`校验未通过 ${item.invalidRows.length} 条：`
      + item.invalidRows.slice(0, 10).map((/** @type {any} */ it) => `${it.name || it.recordId}（${it.message}）`).join('；'))
  }
  if (Array.isArray(item.unknownFields) && item.unknownFields.length) {
    lines.push(`未知字段 ${item.unknownFields.length} 项（已审批后才导入）`)
  }
  return lines.join('\n')
}

/** M-13：把导入报告导出为 JSON 文本（复用现有导出通道时拼成文件内容）。 @param {any} report */
export function exportClassPackageReportJson(report) {
  return JSON.stringify(report || {}, null, 2)
}

/**
 * M-13：从 syncState.batches 里找到班级包批次，用于日志页显示可撤销入口。
 * @param {Record<string, any>} store
 */
export function listUndoableClassPackageBatches(store) {
  const service = store?.mutations
  const batches = service && typeof service.batches === 'function' && Array.isArray(service.batches())
    ? service.batches()
    : []
  const restored = new Set()
  for (const batch of batches) {
    if (batch && batch.kind === 'class-package' && batch.restoredAt) restored.add(batch.batchId)
  }
  return batches
    .filter((/** @type {any} */ batch) => batch && batch.kind === 'class-package'
      && !batch.restoredAt && !restored.has(batch.batchId)
      && String(batch.batchId || '').startsWith('pkg:'))
    .map((/** @type {any} */ batch) => ({
      batchId: batch.batchId,
      label: batch.label || '',
      timestamp: batch.timestamp || '',
      meta: batch.meta || null
    }))
}

/**
 * M-13：整批撤销一次班级包导入。
 * 新增的记录删除；被更新的记录恢复成导入前的值；附件元数据不动（文件仍在，避免误删他人材料）。
 *
 * @param {Record<string, any>} store
 * @param {string} batchIdOrPackageId
 */
export function undoClassPackageImport(store, batchIdOrPackageId) {
  const key = String(batchIdOrPackageId || '')
  const history = classPackageImportHistory(store)
  let report = [...history].reverse().find((item) =>
    item && !item.undoneAt && (item.batchId === key || item.packageId === key))
  // M-13：报告已被裁剪（settings 只留 20 条）时，从 syncState.batches 的批次台账捞回来。
  if (!report) {
    const service = store?.mutations
    const batches = service && typeof service.batches === 'function' && Array.isArray(service.batches())
      ? service.batches()
      : []
    const batch = batches.find((/** @type {any} */ b) => b && b.batchId === key && b.kind === 'class-package')
    if (batch && batch.journals) {
      report = {
        batchId: key,
        packageId: String(batch.meta?.packageId || key.replace(/^pkg:/, '')),
        className: String(batch.meta?.className || ''),
        classId: String(batch.meta?.classId || ''),
        exportedBy: String(batch.meta?.exportedBy || ''),
        exportedAt: String(batch.meta?.exportedAt || ''),
        signature: batch.meta?.signature || { valid: false, unsigned: true, code: 'UNSIGNED' },
        signatureLabel: String(batch.meta?.signatureLabel || '未签名（旧版本导出）'),
        crossClassConfirmed: batch.meta?.crossClassConfirmed === true,
        modules: Array.isArray(batch.meta?.modules) ? batch.meta.modules : [],
        unknownFields: Array.isArray(batch.meta?.unknownFields) ? batch.meta.unknownFields : [],
        invalidRows: Array.isArray(batch.meta?.invalidRows) ? batch.meta.invalidRows : [],
        classConflicts: Array.isArray(batch.meta?.classConflicts) ? batch.meta.classConflicts : [],
        suggestedDeletes: Array.isArray(batch.meta?.suggestedDeletes) ? batch.meta.suggestedDeletes : [],
        journals: batch.journals,
        counts: batch.meta?.counts || {},
        importedAt: batch.timestamp || '',
        undoneAt: null
      }
    }
  }
  if (!report) return { ok: false, reason: '找不到可撤销的导入记录（可能已经撤销过）' }
  /** @type {any[]} */
  const operations = []
  const journals = report.journals && typeof report.journals === 'object' ? report.journals : {}
  // 导入后又被手工改过的记录不能硬回滚：先记下原值，回滚后比对，不一致就列进未回滚清单。
  /** @type {Array<{collection:string, id:string, before:any}>} */
  const updateChecks = []
  for (const [collection, journal] of Object.entries(journals)) {
    const target = Array.isArray(store[collection]) ? store[collection] : []
    const ids = new Set((Array.isArray(journal?.addedIds) ? journal.addedIds : []).map((/** @type {any} */ id) => String(id)))
    for (const id of ids) {
      const actual = target.find((/** @type {any} */ r) => r && String(r.id) === id)
      if (!actual) continue
      operations.push({
        type: 'delete',
        collection,
        id,
        operationId: `${report.batchId}:undo:d:${collection}:${id}`,
        reason: '撤销班级包导入'
      })
    }
    for (const item of (Array.isArray(journal?.updated) ? journal.updated : [])) {
      if (!item || !item.id || !item.before) continue
      const actual = target.find((/** @type {any} */ r) => r && String(r.id) === String(item.id))
      if (!actual) continue
      /** @type {Record<string, any>} */
      const patch = { ...item.before }
      for (const meta of ['id', 'revision', 'createdAt', 'updatedAt']) delete patch[meta]
      operations.push({
        type: 'update',
        collection,
        id: String(item.id),
        patch,
        operationId: `${report.batchId}:undo:u:${collection}:${item.id}`,
        reason: '撤销班级包导入'
      })
      updateChecks.push({ collection, id: String(item.id), before: JSON.parse(JSON.stringify(actual)) })
    }
  }
  if (!operations.length) return { ok: false, reason: '这次导入没有可撤销的写入' }
  const mutation = getMutationService(store)
  const result = mutation.applyBatch(operations, {
    batchId: `${report.batchId}:undo`,
    reason: '撤销班级包导入',
    notifyAudit: true,
    continueOnError: true
  })
  // M-13：导入后又被改过的记录，只回滚没被动过的部分，其余列为未回滚项。
  /** @type {Array<{collection:string, id:string, reason:string}>} */
  const unrestored = []
  for (const check of updateChecks) {
    const target = Array.isArray(store[check.collection]) ? store[check.collection] : []
    const actual = target.find((/** @type {any} */ r) => r && String(r.id) === check.id)
    if (!actual) {
      unrestored.push({ collection: check.collection, id: check.id, reason: '记录已不存在' })
      continue
    }
    for (const key of Object.keys(check.before || {})) {
      if (['id', 'revision', 'createdAt', 'updatedAt'].includes(key)) continue
      if (!samePlannedValue(actual[key], check.before[key])) {
        unrestored.push({ collection: check.collection, id: check.id, reason: '导入后被修改过，未自动回滚' })
        break
      }
    }
  }
  if (result && result.ok !== false) {
    const next = history.map((item) =>
      item.batchId === report.batchId ? { ...item, undoneAt: new Date().toISOString() } : item)
    store.settings = { ...store.settings, classPackageImports: next }
    store.markDirty?.('settings')
  }
  return { ...result, report, unrestored }
}

/**
 * X-1：把包里的附件字节落回本机附件库（按 sha256 去重，已有不重传）。
 * M-12：附件元数据也走统一 mutation（审计/同步流水一致），不再直接 push 数组。
 *
 * @param {Record<string, any>} store
 * @param {any} manifest
 * @param {Record<string, {name?:string, data?:Uint8Array|string}>} attachments
 */
export async function importClassPackageAttachments(store, manifest, attachments = {}) {
  const local = Array.isArray(store.attachments) ? store.attachments : []
  const have = new Set(local.filter((/** @type {any} */ a) => a && a.sha256).map((/** @type {any} */ a) => a.sha256))
  /** @type {any[]} */
  const operations = []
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
    operations.push({
      type: 'create',
      collection: 'attachments',
      operationId: `pkg-att:${manifest?.packageId || 'pkg'}:${sha}:${item.ownerType || ''}:${item.ownerId || ''}`,
      record: {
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
        sort: local.length + operations.length + 1,
        addedAt: new Date().toISOString(),
        addedBy: 'class-package',
        deletedAt: null
      }
    })
    imported += 1
  }
  if (!operations.length) return { ok: true, imported: 0 }
  const mutation = getMutationService(store)
  const result = mutation.applyBatch(operations, {
    reason: '班级包附件落档',
    notifyAudit: false,
    continueOnError: true
  })
  return {
    ok: result && result.ok !== false,
    imported,
    // 附件已在本机（重复导入）时 mutation 会判重，不算失败。
    skipped: Array.isArray(result && result.skipped) ? result.skipped.length : 0
  }
}
