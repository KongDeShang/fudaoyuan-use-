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
 * @param {object}   o.values          公共字段（不含 studentName）
 * @param {Function} o.make            (record) => 完整记录；record 已带 studentName。
 *   各页在这里补 id（`uid(前缀)`）与 createdAt，形状要和 `useCrud` 新增出来的
 *   那条**完全一致** —— 否则"批量加的记录"和"手动加的记录"在导出、统计、
 *   编辑弹窗里会表现不同，而用户根本不知道这两条来路不同。
 * @returns {object[]} 真正落库的记录（条数 = 选中人数，供提示语用）
 */
export function applyBatchEntry(store, { collection, names, values, make }) {
  const list = (Array.isArray(names) ? names : []).filter(n => n && String(n).trim())
  if (!list.length) return []
  if (typeof make !== 'function') throw new Error('applyBatchEntry：缺少 make（怎么造一条记录）')

  // 先造齐、再落库：`make` 抛错时不会留下半批记录
  const records = list.map(name => make({ ...values, studentName: name }))
  for (const r of records) {
    if (!r || !r.id) {
      throw new Error('applyBatchEntry：make 必须返回带 id 的记录（共用 id 会让删一条连带删掉别的）')
    }
  }
  const target = store[collection]
  if (!Array.isArray(target)) {
    throw new Error(`applyBatchEntry：数据集合 ${collection} 不存在`)
  }
  for (const r of records) target.push(r)

  logChangeTo(store, {
    collection,
    action: '添加',
    before: /** @type {any} */ (null),
    // 目标写成参与者名单：日志页那一行要能看出"这次批量动了谁"
    after: { ...values, studentName: list.join('、') },
    count: list.length
  })
  store.markDirty(collection)
  return records
}
