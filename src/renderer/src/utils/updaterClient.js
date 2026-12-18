/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 自动更新的渲染端客户端（批次五 · 7d）。
 *
 * 为什么不走 ebridge.js：与 modelsClient.js 同理 —— 那层是"应用/备份/文档"这类
 * 一直都要用的能力的汇总，而更新这一块**整个可能不存在**（浏览器 dev、
 * 或者打包时压根没配更新源）。放在这里，能一次性把"没有这条通道"处理干净。
 *
 * ## 为什么是模块级单例状态，而不是每个组件各自 invoke
 *
 * 需要读更新的地方有两处：设置页的「软件更新」区（状态 / 按钮 / 历史）和
 * 全局更新弹窗（App.vue 那一层，要在**任何**页面上都能弹出来）。
 * 两处各自 invoke + 各自订阅的话：
 *   · 主进程的状态是**单方面推送**的（启动检查、后台下载），两个订阅者收到的
 *     是同一条消息，天然会分裂出两份可能不同步的副本；
 *   · 设置页被卸载时（它不在 keep-alive 白名单里）订阅会断，而弹窗还得继续工作。
 * 所以状态只有一份，放在这里；两个组件都读它。
 *
 * ## 关于字段名
 *
 * `state` 里的键**原样**来自主进程的快照（autoUpdater.js 的 snapshot()），
 * 这里不做重命名、不做扁平化。本项目已经栽过一次"两侧契约漂移"（徐工档位
 * 切换，一侧传裸串一侧读 .id），再引入一层字段映射就是第二次。
 *
 * ## 状态文案只在这里定义一次
 *
 * `updateStatusText()` 同时给设置页和弹窗用。两边各写一套"已是最新 / 有新版本"
 * 的话，改一处忘一处就会出现"设置页说已是最新、弹窗说发现新版本"。
 */
import { reactive } from 'vue'

/** 没有任何消息时的初值。每个键都必须在，界面才能不做 null 判断地渲染。 */
const EMPTY = {
  status: 'idle',
  strategy: 'auto',
  currentVersion: '',
  available: null,      // { version, notes, releaseDate }
  progress: null,       // { percent, transferred, total, bytesPerSecond }
  error: '',
  checkedAt: '',
  source: { ok: false, reason: '', detail: '' },
  skipVersion: '',
  history: []           // [{ at, action, version }]
}

/** 全应用唯一一份更新状态。data.ready=true 表示已经问过主进程一次。 */
export const updateState = reactive({
  ready: false,
  data: { ...EMPTY, source: { ...EMPTY.source } }
})

/** 当前环境有没有更新这条通道（浏览器模式下没有） */
export function updateAvailable() {
  return !!(
    typeof window !== 'undefined' &&
    window.electronAPI &&
    window.electronAPI.update
  )
}

/** @param {any} snapshot */
function apply(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return
  // 浅合并 + 兜底：主进程在"还没有任何状态"时也可能推一条，缺的键回落到默认值。
  // 不做字段重命名（见文件头）。
  updateState.data = {
    ...EMPTY,
    ...updateState.data,
    ...snapshot,
    source: { ...EMPTY.source, ...(snapshot.source || {}) },
    history: Array.isArray(snapshot.history) ? snapshot.history : updateState.data.history
  }
}

/**
 * 调一个更新通道。
 *
 * 每个通道的返回值都带 `state`（主进程侧统一拼的），所以这里顺手把状态刷一遍 ——
 * 界面就不必"先调用、再单独 invoke 一次 getState"，那中间有一个能看出不一致的窗口。
 *
 * 桥没有 / 通道名写错 / 主进程抛错，三种都收敛成 `{ ok:false, error }`：
 * 调用方永远拿到一个能显示的失败，而不是 undefined 或者一个未捕获的 rejection。
 */
async function call(/** @type {any} */ name, /** @type {any[]} */ ...args) {
  if (!updateAvailable() || typeof window.electronAPI.update[name] !== 'function') {
    return { ok: false, reason: 'no-electron', error: '浏览器模式下没有自动更新' }
  }
  try {
    const r = await window.electronAPI.update[name](...args)
    if (r && r.state) apply(r.state)
    if (!r || typeof r !== 'object') return { ok: false, error: '更新通道没有返回结果' }
    return r
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err) }
  }
}

// ── 订阅只挂一次 ────────────────────────────────────────────────────
let watching = false
/** @type {(() => void) | null} */
let unsubscribe = null

/**
 * 启动监听并取一次全量状态。幂等：App.vue 启动时调一次，设置页挂载时再调一次也只有一个订阅。
 *
 * @returns {Promise<object>} 最近一次的状态（拿不到桥时返回当前默认值）
 */
export async function startUpdateWatch() {
  if (watching) return updateState.data
  watching = true
  if (!updateAvailable()) {
    updateState.ready = true
    return updateState.data
  }
  if (typeof window.electronAPI.update.onStatus === 'function') {
    unsubscribe = window.electronAPI.update.onStatus(apply)
  }
  // 窗口刚起来时，主进程那边可能已经查过了（启动检查排在前、推送被丢掉），
  // 所以这里必须主动问一次，不能等下一次推送。
  const r = await call('status')
  updateState.ready = true
  if (!r.ok) updateState.data = { ...updateState.data, error: r.error || '' }
  return updateState.data
}

/** 停掉监听（应用卸载时）。测试里也用它把单例复位。 */
export function stopUpdateWatch() {
  if (unsubscribe) {
    try { unsubscribe() } catch (_) { /* 订阅已经断了也不要紧 */ }
  }
  unsubscribe = null
  watching = false
}

// ── 对外动作 ────────────────────────────────────────────────────────

/** 手动检查更新。**用户点的**，所以失败必须带原因回来给界面显示。 */
export const checkForUpdate = () => call('check')
/** 下载（notify 档下用户点「立即下载」时才走这里） */
export const downloadUpdate = () => call('download')
/** 重启并安装（只在 status === 'downloaded' 时主进程才放行） */
export const installUpdate = () => call('install')
/** 三档策略：auto / notify / off */
export const setUpdateStrategy = (/** @type {any} */ strategy) => call('setStrategy', strategy)
/** 跳过某个版本 */
export const skipUpdateVersion = (/** @type {any} */ version) => call('skipVersion', version)

// ── 给界面用的派生信息（文案只在这里定义一次）──────────────────────

/**
 * 状态 → 一句话。
 *
 * 每一句都必须是**这件事的实情**，尤其两条：
 *   · no-source 不能说"已是最新"，那是把"没有更新通道"说成"你是最新版"；
 *   · disabled 不能说"检查失败"，用户自己关的，不是错了。
 *
 * downloaded 那句在批次六 · 8a 之后改了：以前写"重启后生效"，暗含"正常退出就会装上"。
 * 那条路（autoInstallOnAppQuit）已经关掉 —— 安装必须由用户在弹窗里点一次触发，
 * 好在那一步里把更新前的备份做掉。所以这里照实说"点重启安装后生效"。
 */
export function updateStatusText(/** @type {any} */ s) {
  const st = (s && s.status) || 'idle'
  switch (st) {
    case 'disabled': return '自动更新已关闭'
    case 'no-source': return '此安装包没有内置更新地址'
    case 'checking': return '正在检查更新…'
    case 'up-to-date': return '已是最新版本'
    case 'available': return `发现新版本 v${(s.available && s.available.version) || ''}`
    case 'downloading': return '正在下载更新…'
    case 'downloaded': return '更新已下载，点「重启安装」后生效'
    // errorPhase（2026-12-03 P1-6）：下载中断说"检查更新失败"，用户会反复点检查
    // 而不是重试下载。主进程在 error 事件里按到达前的 status 判定阶段。
    case 'error': return s.errorPhase === 'download'
      ? '更新包下载失败，请检查网络后重试下载'
      : (s.errorPhase === 'install' ? '安装更新失败' : '检查更新失败')
    default: return '尚未检查过更新'
  }
}

/** 状态 → el-tag 的类型（一眼看出好坏，不用读文字） */
export function updateStatusType(/** @type {any} */ s) {
  const st = (s && s.status) || 'idle'
  if (st === 'error') return 'danger'
  if (st === 'available' || st === 'downloaded') return 'success'
  if (st === 'no-source') return 'warning'
  return 'info'
}

/** 能不能点「检查更新」。没源 / 关了 / 正在查，三种都不该让按钮亮着。 */
export function canCheckNow(/** @type {any} */ s) {
  const st = (s && s.status) || 'idle'
  if (!updateAvailable()) return false
  if (st === 'checking' || st === 'downloading') return false
  if (st === 'disabled' || st === 'no-source') return false
  return true
}

export const STRATEGY_LABELS = [
  { value: 'auto', label: '自动', hint: '发现新版本后台下好，只在重启安装时问你一句' },
  { value: 'notify', label: '询问', hint: '发现新版本先告诉你，下不下由你决定' },
  { value: 'off', label: '关闭', hint: '不检查更新，也不下载' }
]
