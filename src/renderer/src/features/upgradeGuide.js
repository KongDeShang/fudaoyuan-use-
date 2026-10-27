/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 升级引导（批次 0 · P-03）
 *
 * 一条产品规矩：**不说"没权限"，说"升级"**。
 * 用户撞到一个自己用不了的功能时，"你无权使用该功能"是把人堵在门外；
 * "这个功能在标准版里，升级之后你能…"才是一条路。所以这里的每一句文案
 * 都从开关表的 `upgradeHint` 来（那是产品写的话，不是这里现编的）。
 *
 * 另一条：**24 小时内同一个功能只提示一次**。反复弹同一个框不会让人升级，
 * 只会让人学会闭着眼睛点确定 —— 那时候他就再也不读弹窗了，连真要紧的那次也不读。
 *
 * 批次 0 的**如实交代**：升级入口本身还没有（激活页是长期线 B1 的 P-05），
 * 所以这个弹窗现在**只有一个「知道了」**，不摆一个按下去没反应的"立即升级"。
 * 等 B1 落地时由调用方传 onUpgrade，弹窗才长出第二个按钮。
 */
import { ElMessageBox } from 'element-plus'
import { useTierStore } from './tierStore'

/** 同一个功能的两次提示至少隔这么久 */
export const UPGRADE_PROMPT_MS = 24 * 60 * 60 * 1000

const KEY_PREFIX = 'edu-workbench:upgrade-prompt:'

/** 能写就返回 localStorage，写不了就 null（隐私模式/无 DOM 的测试环境） */
function slot() {
  if (typeof localStorage === 'undefined') return null
  try {
    localStorage.getItem(KEY_PREFIX + 'probe')
    return localStorage
  } catch (_) {
    return null
  }
}

/**
 * 该不该弹。没有存储（隐私模式、node 测试）时**返回 true** ——
 * 宁可多提示一次，也不要因为存不下就永远不提示（那才是静默失败）。
 */
/** @param {any} key */
export function shouldPrompt(key, now = Date.now(), storage = slot()) {
  if (!storage) return true
  const last = Number(storage.getItem(KEY_PREFIX + key))
  if (!Number.isFinite(last) || last <= 0) return true
  return now - last >= UPGRADE_PROMPT_MS
}

/** 记下"刚为这个功能弹过" */
/** @param {any} key */
export function markPrompted(key, now = Date.now(), storage = slot()) {
  if (!storage) return
  try { storage.setItem(KEY_PREFIX + key, String(now)) } catch (_) { /* 存不下就下次再说 */ }
}

/** 清掉某个功能的提示记录（"设置里点过升级/已升级"之后要用） */
/** @param {any} key */
export function clearPrompted(key, storage = slot()) {
  if (!storage) return
  try { storage.removeItem(KEY_PREFIX + key) } catch (_) { /* 同上 */ }
}

/**
 * 弹一次升级引导。返回 true 表示**这次真的弹了**（调用方据此决定要不要跳转）。
 *
 * @param {string} key 功能开关名
 * @param {Object} [opts]
 * @param {Function} [opts.onUpgrade] 有升级入口时传（B1 之后）。不传就只有一个「知道了」
 * @param {boolean} [opts.force] 无视 24 小时节流（"设置 → 关于"里主动看，不算打扰）
 */
export async function promptUpgrade(key, opts = {}) {
  const store = useTierStore()
  const c = store.check(key)
  if (c.ok) return false
  if (!opts.force && !shouldPrompt(key)) return false
  markPrompted(key)

  const name = (c.flag && (/** @type {any} */ (c.flag)).name) || '这个功能'
  const to = c.requiredTierName || '更高的档位'
  const body = c.upgradeHint ? `${name}：${c.upgradeHint}。` : `${name}在${to}里。`
  const title = `升级到${to}`

  try {
    if (typeof opts.onUpgrade === 'function') {
      await ElMessageBox.confirm(body, title, {
        confirmButtonText: '了解升级',
        cancelButtonText: '以后再说',
        type: 'info',
        customClass: 'upgrade-guide'
      })
      opts.onUpgrade(key)
    } else {
      // 还没有升级入口：只讲清楚，不摆一个按下去没反应的按钮
      await ElMessageBox.alert(body, title, {
        confirmButtonText: '知道了',
        type: 'info',
        customClass: 'upgrade-guide'
      })
    }
  } catch (_) {
    /* 关掉弹窗 = 以后再说，不是错误 */
  }
  return true
}
