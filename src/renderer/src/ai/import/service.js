/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * AI 文件导入的运行时服务：
 *   · 维护「待确认导入提案」队列（内存态，不落盘原始文件内容）；
 *   · 识别目标模块 → 生成预览计划（plan.js）；
 *   · 用户确认后：重新校验权限与计划 → 创建导入前恢复点 → 生成批量操作 →
 *     mutation.applyBatch 写入 → 记「导入」日志（含撤销台账）。
 *
 * 所有业务写入都走 store.mutations；AI 不会在确认前改任何数据。
 */

import { useAppStore } from '../../stores/appStore'
import { resolveClassScope, scopedStoreForAi } from '../../ai-core/classScope'
import { canAccessDomain, canWriteRecords, COLLECTION_TO_MODULE, viewerRole } from '../../features/accessControl'
import { getSheet } from '../../utils/dataSheets'
import { createImportRecoveryPoint } from '../../utils/importRecovery'
import { logChangeTo } from '../../utils/operationLog'
import { uid } from '../../utils/dates'
import { buildMaterialRecord, buildMaterialSheet, materialContentMatches } from '../../utils/materialImport'
import { matchImportHeaderDetailed } from '../../utils/importAliases'
import { isElectron } from '../../utils/ebridge'
import { detectImportTarget, buildImportPlan } from './plan'
import { importQueue as queue, nextImportId, isImportPending, expireOrphanImports, resetImportQueue } from './queue'

function normalizeTable(table) {
  const headers = Array.isArray(table && table.headers) ? table.headers.map((h) => String(h ?? '').trim()) : []
  const rows = Array.isArray(table && table.rows) ? table.rows : []
  const lines = Array.isArray(table && table.lines) ? table.lines : rows.map((_, i) => i + 2)
  return { headers, rows, lines }
}

/** JSON 文件是记录数组：转成和 CSV/Excel 一样的「表头 + 行」再走同一套映射。 */
export function tableFromObjects(objects) {
  const list = (Array.isArray(objects) ? objects : []).filter((o) => o && typeof o === 'object' && !Array.isArray(o))
  const headers = []
  const seen = new Set()
  for (const obj of list) {
    for (const key of Object.keys(obj)) {
      if (key === 'id' || key === 'createdAt' || key === 'revision') continue
      if (!seen.has(key)) {
        seen.add(key)
        headers.push(key)
      }
    }
  }
  const rows = list.map((obj) => headers.map((key) => {
    const v = obj[key]
    if (v == null) return ''
    if (Array.isArray(v)) return v.join('、')
    if (typeof v === 'object') {
      try { return JSON.stringify(v) } catch (_) { return '' }
    }
    return String(v)
  }))
  return { headers, rows, lines: rows.map((_, i) => i + 2) }
}

/**
 * 把上传文件整理成"材料快照"导入计划：不经过 DATA_SHEETS、不改字段名、不补默认字段。
 * 这是在识别不出业务模块时的唯一兜底，不是第二套字段映射。
 */
function materialDraftForEntry(entry, store) {
  const table = entry.table || { headers: [], rows: [], lines: [] }
  const totalRows = (table.rows || []).length
  const doc = buildMaterialSheet({
    matrix: [table.headers, ...table.rows],
    lines: [1, ...(table.lines.length ? table.lines : table.rows.map((_, i) => i + 2))],
    headerRow: 0
  })
  const candidate = buildMaterialRecord({
    fileName: entry.fileName,
    fileType: String(entry.content?.fileType || ''),
    sheetName: String(entry.content?.sheetName || entry.fileName),
    view: doc,
    id: uid('material')
  })
  const duplicate = (store.materials || []).some(existing => materialContentMatches(existing, candidate))
  const stats = {
    totalRows,
    validRows: duplicate ? 0 : totalRows,
    added: duplicate ? 0 : totalRows,
    updated: 0,
    skipped: duplicate ? totalRows : 0,
    failed: 0,
    duplicates: duplicate ? totalRows : 0,
    unchanged: 0,
    warnings: 0,
    rooms: 0,
    students: 0
  }
  return {
    kind: duplicate ? 'invalid' : 'ready',
    collection: 'materials',
    label: '上传材料',
    title: '上传材料原样导入',
    fileName: entry.fileName,
    material: true,
    summary: duplicate
      ? `已读取《${entry.fileName}》共 ${totalRows} 行；本机已有内容完全相同的材料，本次不会重复写入。字段名、列顺序与内容保持不变。`
      : `系统里没有明确对应的业务模板，按上传文件原样处理：${totalRows} 行、${(table.headers || []).length} 列。字段名、列顺序与值都不改写，不补默认字段。确认后才会写入；导入前会自动备份，可整体撤销。`,
    stats,
    questions: [],
    skippedRows: duplicate ? [{ line: 1, reason: '内容与已有材料完全相同' }] : [],
    failures: [],
    warnings: [],
    changes: duplicate ? [] : [{
      label: entry.fileName,
      old: '',
      new: `${totalRows} 行、${(table.headers || []).length} 列：${(table.headers || []).slice(0, 6).join('、')}`
    }],
    preparedRows: doc.rows,
    lines: doc.rows.map(row => row.line),
    plan: {
      operations: duplicate ? [] : [{ type: 'create', collection: 'materials', record: candidate }],
      stat: { added: duplicate ? 0 : 1, updated: 0, skipped: 0, undo: { addedIds: duplicate ? [] : [(candidate.id || '')], updated: [] } },
      records: duplicate ? [] : [candidate]
    }
  }
}

/**
 * 判断文件是否真的能对上某个业务模板：必填/主键列都要能在原始表头里指出来。
 * 这只是"是否明确匹配"的判断，不生成字段映射，也不改用户文件。
 */
function mapRowsToFieldKeys(sheet, table, settings) {
  const headers = Array.isArray(table?.headers) ? table.headers : []
  const fields = new Set()
  for (const header of headers) {
    const hit = matchImportHeaderDetailed(sheet, settings || {}, header)
    if (hit && hit.field) fields.add(hit.field)
  }
  const keyFields = [...(sheet.key || []), ...(sheet.keyAlt || [])]
  const requiredFields = (sheet.collection === 'dorm'
    ? ['room']
    : [
        ...keyFields,
        ...((sheet.template || []).filter(f => f && f.required).map(f => f.key))
      ]).filter(Boolean)
  const complete = requiredFields.length ? requiredFields.every(field => fields.has(field)) : fields.size > 0
  return { complete, fields }
}

function sheetLabelOf(collection) {
  if (collection === 'materials') return '上传材料'
  const sheet = getSheet(collection)
  return sheet ? sheet.label : collection
}

function permissionFor(collection) {
  const role = viewerRole()
  if (role === 'student' || role === 'anonymous') {
    return { ok: false, reason: '当前身份为只读，不能导入或批量写入文件' }
  }
  const moduleId = COLLECTION_TO_MODULE[collection] || collection
  if (!canAccessDomain(moduleId) || !canWriteRecords({ collection })) {
    return { ok: false, reason: `当前身份没有「${sheetLabelOf(collection)}」的写入权限` }
  }
  return { ok: true }
}

function deniedDraft({ collection, fileName, totalRows, reason }) {
  const label = collection ? sheetLabelOf(collection) : ''
  return {
    kind: 'invalid',
    collection: collection || '',
    label,
    title: label ? `导入${label}` : '文件导入',
    fileName,
    summary: `《${fileName}》未导入：${reason}。现有数据没有改变。`,
    stats: {
      totalRows, validRows: 0, added: 0, updated: 0, skipped: 0,
      failed: 0, duplicates: 0, unchanged: 0, warnings: 0, rooms: 0, students: 0
    },
    questions: [],
    skippedRows: [],
    failures: [],
    warnings: [],
    changes: []
  }
}

function computeEntryDraft(entry) {
  const store = useAppStore()
  const table = entry.table
  const settings = store.settings || {}
  const totalRows = (table.rows || []).length

  let collection = entry.collection
  if (!collection) {
    const detected = detectImportTarget({
      headers: table.headers,
      fileName: entry.fileName,
      userText: entry.userText,
      settings
    })
    // 有明确业务模板且每个必填字段都能在文件里点名时才走字段映射；
    // 只是文件名/表头"有点像"某个栏目时，按上传文件原样保存，不补字段、不替换表头。
    if (detected.collection && !detected.ambiguous) {
      const candidateSheet = getSheet(detected.collection)
      const mapped = candidateSheet ? mapRowsToFieldKeys(candidateSheet, table, settings) : null
      if (mapped && mapped.complete) {
        collection = detected.collection
        entry.collection = collection
      } else {
        entry.collection = 'materials'
        return materialDraftForEntry(entry, store)
      }
    } else {
      entry.collection = 'materials'
      return materialDraftForEntry(entry, store)
    }
  }

  const permission = collection === 'materials'
    ? { ok: true }
    : permissionFor(collection)
  if (!permission.ok) {
    return deniedDraft({ collection, fileName: entry.fileName, totalRows, reason: permission.reason })
  }

  const scope = resolveClassScope(store)
  const scoped = scopedStoreForAi(store, scope)
  const students = (scoped && scoped.students) || store.students || []
  const existingRecords = (store[collection] && Array.isArray(store[collection])) ? store[collection] : []

  const draft = buildImportPlan({
    table,
    fileName: entry.fileName,
    userText: entry.userText,
    collection,
    overrides: entry.overrides,
    students,
    existingRecords,
    settings,
    storeContext: store,
    content: entry.content,
    allowMaterial: true
  })

  if (draft.kind === 'ready' && !isElectron()) {
    draft.summary += ' 当前为浏览器预览模式，无法创建导入前恢复点；正式使用请用桌面版。'
    draft.browserNoRecovery = true
  }
  return draft
}

/**
 * 建一个待确认的导入提案（只解析与预演，不写库）。
 * @param {{ table: any, fileName: string, userText?: string, collection?: string }} input
 */
export function createImportProposal({ table, fileName = '未命名文件', userText = '', collection = '', content = {} }) {
  const id = nextImportId()
  const entry = {
    id,
    status: 'pending',
    collection: String(collection || ''),
    table: normalizeTable(table),
    content: content && typeof content === 'object' ? { ...content } : {},
    fileName: String(fileName || '未命名文件'),
    userText: String(userText || ''),
    overrides: { columns: {}, defaultBuilding: '', memberNone: false },
    createdAt: Date.now()
  }
  queue.set(id, entry)
  const draft = computeEntryDraft(entry)
  return { id, draft }
}

/**
 * 用户补充/修改了关键确认项（目标模块、列映射、统一楼栋）后重新整理。
 * @param {string} id
 * @param {Array<{ key: string, value: any }>} answers
 */
export function refineImportProposal(id, answers = []) {
  const entry = queue.get(String(id))
  if (!entry || entry.status !== 'pending') return null
  for (const answer of answers || []) {
    const key = String(answer && answer.key || '')
    const value = answer && answer.value != null ? String(answer.value) : ''
    if (key === 'collection') {
      entry.collection = value
      continue
    }
    if (key === 'defaultBuilding') {
      entry.overrides.defaultBuilding = value.trim()
      continue
    }
    if (key.startsWith('column:')) {
      const field = key.slice('column:'.length)
      if (value === '__none__') {
        if (field === 'members') {
          entry.overrides.memberNone = true
          delete entry.overrides.columns[field]
        }
        continue
      }
      if (value === '') {
        if (field === 'building') delete entry.overrides.columns[field]
        continue
      }
      const idx = Number(value)
      if (Number.isInteger(idx) && idx >= 0) {
        entry.overrides.columns[field] = idx
        if (field === 'members') entry.overrides.memberNone = false
      }
    }
  }
  return computeEntryDraft(entry)
}

/** 用户确认导入：重新校验 → 恢复点 → 批量写库 → 记日志 → 出队。 */
export async function confirmImportProposal(id) {
  const entry = queue.get(String(id))
  if (!entry || entry.status !== 'pending') {
    return { ok: false, reason: '这次导入提案已失效，请重新上传文件' }
  }
  const draft = computeEntryDraft(entry)
  if (draft.kind !== 'ready') {
    return { ok: false, reason: draft.summary || '文件内容或字段还不完整，暂时不能导入', draft, notReady: true }
  }
  if (!draft.plan || !Array.isArray(draft.plan.operations) || !draft.plan.operations.length) {
    return { ok: false, reason: '没有生成可执行的导入变更，现有数据没有改变' }
  }

  const store = useAppStore()
  const recovery = await createImportRecoveryPoint(store)
  if (!recovery.ok && !recovery.browser) {
    return {
      ok: false,
      reason: `导入已中止，现有数据没有改变。自动备份失败：${recovery.error || '未知原因'}。请先检查备份目录和磁盘空间后再试`
    }
  }

  const collection = draft.collection === 'materials' ? 'materials' : entry.collection
  const sheet = getSheet(collection)
  const sheetLabel = collection === 'materials' ? '上传材料' : ((sheet && sheet.label) || collection)
  const batchId = uid('import-batch')
  const operations = draft.plan.operations.map((operation, index) => ({
    ...operation,
    operationId: `${batchId}:${index + 1}`
  }))
  const journals = { [collection]: draft.plan.stat.undo }
  const applied = store.mutations.applyBatch(operations, {
    batchId,
    reason: `ai-import:${collection}`,
    notifyAudit: false,
    batchJournal: {
      kind: 'import',
      label: `${sheetLabel}AI导入`,
      journals
    }
  })
  if (!applied || !applied.ok) {
    return {
      ok: false,
      reason: (applied && applied.conflict && applied.conflict.message) || '导入失败，现有数据没有改变'
    }
  }

  const stats = draft.stats
  const summaryText = `新增 ${stats.added} 条，更新 ${stats.updated} 条`
    + (stats.skipped ? `，跳过/失败 ${stats.skipped} 行` : '')
  const log = logChangeTo(store, {
    collection,
    action: '导入',
    count: stats.added + stats.updated,
    source: 'import',
    detail: `${sheetLabel}${collection === 'materials' ? '原样' : ''}导入（${entry.fileName}）：${summaryText}`,
    extra: {
      importBatchId: batchId,
      batchOperationIds: applied.operationIds || [],
      undoImport: { collection, journal: draft.plan.stat.undo }
    }
  })

  entry.status = 'done'
  queue.delete(entry.id)
  return {
    ok: true,
    logId: (log && log.id) || '',
    stats,
    added: stats.added,
    updated: stats.updated,
    skippedRows: draft.skippedRows || [],
    warnings: draft.warnings || [],
    changes: draft.changes || [],
    fileName: entry.fileName,
    collection,
    label: sheetLabel,
    recovery: recovery.browser ? { browser: true } : { path: recovery.path || '', dir: recovery.dir || '' }
  }
}

export function cancelImportProposal(id) {
  const entry = queue.get(String(id))
  if (!entry || entry.status !== 'pending') return { ok: false, reason: '这次导入提案已失效' }
  entry.status = 'cancelled'
  queue.delete(entry.id)
  return { ok: true }
}

export { isImportPending, expireOrphanImports, resetImportQueue }
