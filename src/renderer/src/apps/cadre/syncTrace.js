/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 同步诊断记录（计划 A-2 · 真机验收留痕）。
 *
 * 只记「什么时间发生了什么」的摘要（数量、结果、简短原因），**不记任何字段值**：
 * 冲突只记集合与字段名，不记双方内容；错误只记人话原因。真机验收时在协作页
 * 「导出一份同步记录」拿 JSONL，与验收清单一起回传留档。
 *
 * 容量：内存 500 条环形 + localStorage 持久化（防刷新丢失）；导出即全部落盘内容。
 */

const KEY = 'cadre-sync-trace'
const CAP = 500

/** @type {{t:string, kind:string, summary:string}[]} */
let buffer = []

try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '[]')
  if (Array.isArray(saved)) buffer = saved.slice(-CAP)
} catch (_) {
  buffer = []
}

let flushTimer = /** @type {any} */ (null)

function flush() {
  try {
    localStorage.setItem(KEY, JSON.stringify(buffer.slice(-CAP)))
  } catch (_) {
    // 隐私模式/容量不足：内存仍可用，只是刷新后丢记录——如实降级，不打扰用户
  }
}

/**
 * 记一条同步事件。summary 由调用方保证不含敏感正文（守卫测试钉住这一点）。
 * @param {string} kind 事件类型：discover / join / pair-code / sync / sync-error /
 *   conflict-resolved / revoke / attachment
 * @param {string} summary 人话摘要
 */
export function recordSyncTrace(kind, summary) {
  buffer.push({ t: new Date().toISOString(), kind, summary: String(summary).slice(0, 200) })
  if (buffer.length > CAP) buffer = buffer.slice(-CAP)
  clearTimeout(flushTimer)
  flushTimer = setTimeout(flush, 300)
}

/** 导出为 JSONL（每行一条）。 */
export function exportSyncTrace() {
  flush()
  return buffer.map((e) => JSON.stringify(e)).join('\n')
}

/** 当前条数（测试与导出按钮角标用）。 */
export function syncTraceCount() {
  return buffer.length
}

/** 清空（设置页「清除同步记录」用；真机验收前清一次再跑更干净）。 */
export function clearSyncTrace() {
  buffer = []
  try { localStorage.removeItem(KEY) } catch (_) { /* 同上 */ }
}
