/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 预警上下文的统一缓存入口（O-5）。
 *
 * buildContext 是 O(学生 × 记录) 的重计算：风险雷达、预警面板、画像、主动建议
 * 各调一遍就是白算四遍。这里按「store 对象 + dataRevision + 日期」做一层极薄缓存：
 * 同一次数据变更、同一天内，buildContext 只算一次。
 */

import { buildContext } from '../ai-core/alertRules'
import { toDateStr } from './dates'

/** @type {any} */
let cachedStore = null
let cachedRevision = -1
let cachedDate = ''
/** @type {Array<any>|null} */
let cachedContexts = null

/**
 * 取（并缓存）本机预警上下文。now 可注入（跨天刷新时传当天时间戳）。
 * @param {any} store
 * @param {number} [now]
 * @returns {Array<any>}
 */
export function getAlertContexts(store, now = Date.now()) {
  const revision = Number(store?.dataRevision) || 0
  const date = toDateStr(new Date(now))
  if (cachedStore === store && cachedRevision === revision && cachedDate === date && cachedContexts) {
    return cachedContexts
  }
  cachedContexts = buildContext(store, now)
  cachedStore = store
  cachedRevision = revision
  cachedDate = date
  return cachedContexts
}

/** 按学生 id 建一次索引（Map<id, ctx>）。 */
/** @param {any} store @param {number} [now] */
export function getAlertContextIndex(store, now = Date.now()) {
  const index = new Map()
  for (const ctx of getAlertContexts(store, now)) index.set(ctx.id, ctx)
  return index
}
