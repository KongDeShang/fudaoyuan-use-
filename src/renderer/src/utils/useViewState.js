/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { reactive, watch } from 'vue'
import { useAppStore } from '../stores/appStore'

export const VIEW_STATE_KEY = 'viewState'
const SAVE_DELAY_MS = 120

/**
 * 视图状态共享（模块 B / E，v2.5.0 C4 起落盘）
 *
 * 问题：Finance / Org / Psych / Honor 等「双视图」页面，viewMode / drillIn /
 * filterTerm 是各视图组件自己的 ref。同一个 store 的数据不会不同步，用户感知的
 * 「按班级和按等级数据不同步」其实是**筛选状态没跟着走**：在班级视图选了学期，
 * 切到等级视图时 filterTerm 仍是旧值（或空），两边看着就不是同一批数据。
 *
 * 解法：状态提到组件之外、按 domain 存一份。同一 domain 的所有视图实例读同一个
 * reactive 对象 —— 同页切换视图时筛选自然一致；组件卸载（切页）时状态也不销毁。
 * C4 之后再把它镜像到 settings.viewState，重启回来仍是离开前的筛选与视角。
 *
 * 注意：
 *   · 只存「可恢复的浏览状态」（筛选词、视角、钻取组），不存临时 UI 态
 *     （弹窗开没开、时间线选的是谁 —— 那些每次进来应该是干净的）。
 *   · 内存里每个 domain 只存一个小对象，不是把组件常驻，代价可忽略。
 *   · 用户明确要「重置」时（如筛选条件清空按钮）直接改状态本身即可，watch 会
 *     自动写回 settings。
 *   · 只持久化 defaults 里声明过的键。这样页面临时往 ui 上挂东西时，不会把
 *     大对象、DOM 句柄或一次性弹窗状态塞进用户数据。
 */

/** @type {Map<string, Record<string, any>>} */
const states = new Map()
/** @type {Map<string, ReturnType<typeof setTimeout>>} */
const timers = new Map()

/**
 * @param {unknown} value
 * @param {any} fallback
 * @returns {any}
 */
function plainClone(value, fallback) {
  try {
    return JSON.parse(JSON.stringify(value))
  } catch (_) {
    return fallback
  }
}

/**
 * @param {unknown} value
 * @returns {Record<string, any>}
 */
function plainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

/** @returns {ReturnType<typeof useAppStore> | null} */
function tryStore() {
  try {
    return useAppStore()
  } catch (_) {
    // 纯函数测试或脚本里没有激活 Pinia 时，保持旧的内存态行为。
    return null
  }
}

/**
 * @param {ReturnType<typeof useAppStore> | null} store
 * @param {string} domain
 * @param {Record<string, any>} defaults
 * @returns {Record<string, any>}
 */
function stateFromSettings(store, domain, defaults) {
  const saved = plainObject(store?.settings?.[VIEW_STATE_KEY]?.[domain])
  const base = { ...(defaults || {}) }
  for (const key of Object.keys(base)) {
    if (Object.prototype.hasOwnProperty.call(saved, key)) {
      base[key] = plainClone(saved[key], base[key])
    }
  }
  return base
}

/**
 * @param {Record<string, any>} state
 * @param {Record<string, any>} defaults
 * @returns {Record<string, any>}
 */
function snapshotState(state, defaults) {
  const out = /** @type {Record<string, any>} */ ({})
  for (const key of Object.keys(defaults || {})) {
    out[key] = plainClone(state[key], defaults[key])
  }
  return out
}

/**
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * V-3：这里不能用 `ReturnType<typeof useAppStore>`——本函数回写 store.settings，
 * 类型链 store ← ReturnType ← settings ← 本函数 成环，tsc 5.9 报 TS2502
 * （TS7 恰好能解，但不能依赖版本的环解析）。改为只声明用到的两个成员的
 * 结构化类型，顺带让 utils 层不依赖完整 store 形状。
 * @param {{ settings?: Record<string, any>, markDirty?: (key: string) => void } | null} store
 * @param {string} domain
 * @param {Record<string, any>} state
 * @param {Record<string, any>} defaults
 * @returns {void}
 */
function persistState(store, domain, state, defaults) {
  if (!store) return
  const currentAll = plainObject(store.settings?.[VIEW_STATE_KEY])
  const nextDomain = snapshotState(state, defaults)
  if (sameJson(currentAll[domain], nextDomain)) return
  store.settings = {
    ...(store.settings || {}),
    [VIEW_STATE_KEY]: {
      ...currentAll,
      [domain]: nextDomain
    }
  }
  if (typeof store.markDirty === 'function') store.markDirty('settings')
}

/**
 * @param {ReturnType<typeof useAppStore> | null} store
 * @param {string} domain
 * @param {Record<string, any>} state
 * @param {Record<string, any>} defaults
 * @returns {void}
 */
function schedulePersist(store, domain, state, defaults) {
  if (!store) return
  clearTimeout(timers.get(domain))
  timers.set(domain, setTimeout(() => {
    timers.delete(domain)
    persistState(store, domain, state, defaults)
  }, SAVE_DELAY_MS))
}

/**
 * 取某 domain 的共享视图状态；没有则按 defaults 初始化。
 *
 * @param {string} domain 页面域，如 'finance' / 'org' / 'psych' / 'honor'
 * @param {Record<string, any>} defaults 初始状态（只在首次创建时生效）
 * @returns {Record<string, any>} reactive 状态对象，模板直接 `v-model="ui.xxx"`
 */
export function useViewState(domain, defaults) {
  if (!states.has(domain)) {
    const store = tryStore()
    const seed = stateFromSettings(store, domain, defaults)
    const state = reactive(seed)
    states.set(domain, state)
    watch(
      state,
      () => schedulePersist(store, domain, state, defaults || {}),
      { deep: true }
    )
  }
  return /** @type {Record<string, any>} */ (states.get(domain))
}
