/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 班委端单班作用域（2026-11-03 缺陷批 2）。
 *
 * ## 它堵的是哪一个洞
 *
 * 班委端 UI（学生页等）以 `workspaceClass` 过滤 `store.students`，但 AI 全链路
 * （路由 findClass / 规则引擎 / 工具层 / 模型查询）直查 `store[collection]`，
 * 零处感知单班边界——库中一旦存在跨班数据（历史导入、同步、下发），AI 即跨班作答，
 * 违反 AGENTS.md §5（单班工作区是边界）与 §8（跨班查询禁止）。
 *
 * ## 做法：读侧统一代理
 *
 * AI 的一切取数都读 `store.<集合名>`（数组），本模块把 AI 用到的 store 包成
 * Proxy：数组按单班口径过滤一次、缓存（WeakMap，不重复过滤），其余属性
 * （方法、settings、markDirty 等）原样透传。写入链路（mutation）不经过这个
 * 代理——它只服务「回答生成」的读。
 *
 * ## 过滤口径（与 UI 同源，不另造一套判定）
 *
 *  · 记录带 `class` 或 `className` 字段 → 等于绑定班才保留（学生/班会/课表/毕业生）；
 *  · 记录带 `studentName` 字段 → 姓名须在本班名册（谈话/成绩/考勤等学生关联记录）；
 *    学生姓名为空的集体记录保留（不误伤全班性记录）；
 *  · 两者都没有（政策/竞赛库/待办等非班级记录）→ 保留，不参与班级过滤。
 *
 * 辅导员端（多班）不启用：`resolveClassScope` 恒返回 null，行为与现状完全一致。
 * 未绑定班级的班委实例也不过滤（此时名册为空，规则层会如实说「没有学生」）。
 */
import { PRODUCT_CAPABILITIES } from '../features/productContext'

/**
 * 由绑定班 + 名册构建作用域（纯函数，可单测）。
 * @param {string} boundClass 绑定班级名
 * @param {Array<any>} students store.students
 * @returns {{boundClass:string, roster:Set<string>}}
 */
export function buildScope(boundClass, students = []) {
  const roster = new Set(
    (Array.isArray(students) ? students : [])
      .filter((/** @type {any} */ s) => s && String(s.class || '').trim() === boundClass)
      .map((/** @type {any} */ s) => String(s.name || '').trim())
      .filter(Boolean)
  )
  return { boundClass, roster }
}

/**
 * 解析当前实例的班级作用域。辅导员端或班委未绑定班级时返回 null（不过滤）。
 * 绑定班的来源与 UI 的 `workspaceClass` 同一存储（settings.cadreWorkspace.name）。
 * @param {any} store appStore 实例
 * @returns {{boundClass:string, roster:Set<string>}|null}
 */
export function resolveClassScope(store) {
  if (!PRODUCT_CAPABILITIES.singleClass) return null
  const ws = store && store.settings && store.settings.cadreWorkspace
  const boundClass = String((ws && ws.name) || '').trim()
  if (!boundClass) return null
  return buildScope(boundClass, (store && store.students) || [])
}

/**
 * 单条记录是否保留在单班作用域内（导出供测试直接钉口径）。
 * @param {any} r
 * @param {{boundClass:string, roster:Set<string>}} scope
 * @returns {boolean}
 */
export function keepRecord(r, scope) {
  if (!r || typeof r !== 'object') return true
  // class 字段存在（含空串）：严格等于绑定班——空班级的「未分班」记录不进任何
  // 绑定班视图（与 Students.vue 的 classKeyOf 口径一致）；跨班记录由此被拦。
  if (r.class !== undefined && r.class !== null) {
    return String(r.class).trim() === scope.boundClass
  }
  // className（课表等）：空值视为「不特定班级」，保留（全校性安排不误伤）
  if (r.className !== undefined && r.className !== null) {
    const c = String(r.className).trim()
    return c ? c === scope.boundClass : true
  }
  if (Object.prototype.hasOwnProperty.call(r, 'studentName')) {
    const who = String(r.studentName || '').trim()
    return who ? scope.roster.has(who) : true
  }
  return true
}

/**
 * 把 AI 读侧用的 store 包成单班作用域代理。scope 为 null 时原样返回。
 * 缓存：同一数组只过滤一次（WeakMap 按原数组身份），多次访问不重复计算。
 * @param {any} store
 * @param {{boundClass:string, roster:Set<string>}|null} [scope]
 * @returns {any}
 */
export function scopedStoreForAi(store, scope = null) {
  if (!scope || !store || typeof store !== 'object') return store
  const cache = new WeakMap()
  return new Proxy(store, {
    get(target, prop, receiver) {
      const v = Reflect.get(target, prop, receiver)
      if (!Array.isArray(v)) return v
      let out = cache.get(v)
      if (!out) {
        out = v.filter((/** @type {any} */ r) => keepRecord(r, scope))
        cache.set(v, out)
      }
      return out
    }
  })
}
