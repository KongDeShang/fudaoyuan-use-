/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 批量录入的**落地那一步**（审查 C5）。
 *
 * 「多选学生 → 填一份公共字段 → 给每个人各生成一条记录」这件事，
 * 项目里已经有六处（谈心谈话 / 家长联系 / 荣誉 / 竞赛获奖 / 班团任职 / 党团发展），
 * 每处的差别只在"记录长什么样"，而**最容易错的那一步是一样的**：
 *
 *   · 要为**每一个**选中的学生生成一条，而每条都要带上**自己的**姓名 ——
 *     写错成 `values` 里那个空 studentName（或者循环外拼一次再用 N 次），
 *     结果是 40 条记录全挂在同一个人名下，或者 40 条"未分班"幽灵记录。
 *     这类错误在界面上看不出来：记录条数是对的，名单是错的。
 *   · 每个 id 必须唯一 —— 共用同一个 id 的记录在列表里 key 冲突、
 *     删除一条会连带删掉别人的（`findIndex(r => r.id === ...)` 只认第一个）。
 *   · 日志记**一条汇总**（带 `count`），不是每人一条 ——
 *     一个班 40 人就是 40 条一模一样的日志，日志页立刻被同一件事刷满，
 *     真正要找的那条反而找不着。
 *
 * 所以这里只收这三件事，记录本身交给各页的 `make`。**先把 N 条都造出来再一起
 * 落库**：中途出错时不会留下"前 20 个人已经进去了、后 20 个没有"的半批。
 */
import { logChangeTo } from './operationLog'
import { sortStudentsByNo } from './studentSort'
import { resolveStudent } from './studentRelation'
import { createMutationService } from '../stores/mutation'

/** 批量选择框的学生选项。六个页面共用这一份，字段名与 BatchBar 的契约一致 */
/** @param {any} store */
export function batchStudentOptions(store) {
  return sortStudentsByNo(store.students).map(s => ({
    id: s.id, name: s.name, class: s.class || '', gender: s.gender || ''
  }))
}

/**
 * 把一份公共字段应用给选中的学生，每人一条记录。
 *
 * @param {Record<string, any>} store  Pinia store（按集合名取数组，并调 markDirty）
 * @param {object}   o                 下面这几个字段（这一行不能省，理由见 batchUpdate）
 * @param {string}   o.collection      集合名，如 'honor'（同时用作 markDirty 的键）
 * @param {string[]} o.names           选中的学生姓名（BatchBar 从多选框给的）
 * @param {string[]} [o.ids]           选中的 studentId（同名时靠它区分，优先于姓名）
 * @param {object}   o.values          公共字段（不含 studentName）
 * @param {Function} o.make            (record) => 完整记录；record 已带 studentName。
 *   各页在这里补 id（`uid(前缀)`）与 createdAt，形状要和 `useCrud` 新增出来的
 *   那条**完全一致** —— 否则"批量加的记录"和"手动加的记录"在导出、统计、
 *   编辑弹窗里会表现不同，而用户根本不知道这两条来路不同。
 * @returns {object[]} 真正落库的记录（条数 = 选中人数，供提示语用）
 */
export function applyBatchEntry(store, { collection, names, ids, values, make }) {
  const list = (Array.isArray(names) ? names : []).filter(n => n && String(n).trim())
  if (!list.length) return []
  if (typeof make !== 'function') throw new Error('applyBatchEntry：缺少 make（怎么造一条记录）')

  // 优先用 BatchBar 传来的 studentId（同名也能选准）；没有 id 时才按姓名唯一解析。
  const roster = Array.isArray(store.students) ? store.students : []
  const resolved = list.map((name, idx) => {
    const id = Array.isArray(ids) ? ids[idx] : ''
    if (!roster.length) return { name, id: '' }
    if (id) {
      const hit = roster.find(s => String(s.id) === String(id))
      if (!hit) throw new Error(`学生记录已不在名单里（id ${id}），请重新选择`)
      return { name: hit.name || name, id: hit.id }
    }
    const r = resolveStudent(name, roster)
    if (r.status === 'ambiguous') {
      throw new Error(`学生「${name}」有 ${r.count} 位同名，请用学生选择器按 id 选择`)
    }
    if (!r.student) throw new Error(`学生「${name}」不在档案里，无法关联记录`)
    return { name: r.student.name, id: r.student.id }
  })

  // 先造齐、再落库：`make` 抛错时不会留下半批记录
  const records = resolved.map(({ name, id }) => {
    const base = /** @type {any} */ ({ ...values, studentName: name })
    if (id) base.studentId = id
    return make(base)
  })
  for (const r of records) {
    if (!r || !r.id) {
      throw new Error('applyBatchEntry：make 必须返回带 id 的记录（共用 id 会让删一条连带删掉别的）')
    }
  }
  const target = store[collection]
  if (!Array.isArray(target)) {
    throw new Error(`applyBatchEntry：数据集合 ${collection} 不存在`)
  }
  const mutation = store.mutations || createMutationService({
    getCollection: name => store[name],
    markDirty: part => store.markDirty?.(part),
    actor: () => store.settings?.userName || store.settings?.counselor || '本机用户',
    role: () => 'local',
    deviceId: () => 'local-browser',
    onAudit: entry => store.addLog?.(entry)
  })
  const applied = /** @type {{
   *   ok: boolean,
   *   conflict?: { message?: string },
   *   results: Array<{ record: Record<string, any> }>,
   *   operationIds: string[]
   * }} */ (mutation.applyBatch(
    records.map(record => ({ type: 'create', collection, record })),
    { notifyAudit: false, reason: 'batch-entry' }
  ))
  if (!applied.ok) throw new Error(applied.conflict?.message || '批量写入失败')
  const saved = applied.results.map(item => item.record)

  const log = logChangeTo(store, {
    collection,
    action: '添加',
    before: /** @type {any} */ (null),
    after: { ...values, studentName: resolved.map(r => r.name).join('、') },
    count: resolved.length
  })
  const logEntry = /** @type {Record<string, any>|null} */ (
    log && typeof log === 'object' ? log : null
  )
  if (logEntry) logEntry.operationIds = applied.operationIds
  return saved
}
