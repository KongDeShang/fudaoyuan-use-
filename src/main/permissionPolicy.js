/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 安全策略的**唯一落点**：管 Chromium 给的权限、IPC 通道的产品边界，
 * 以及打包后仍生效的调试开关（留痕用）。
 *
 * 三件事放在一个文件里，是因为它们回答的是同一个问题——"这段代码能碰什么"。
 * 名字里的 permission 同时指这几层，文件头写清楚，免得后人以为 IPC 守卫在别处。
 */

/* ── 第一层：渲染进程的 Chromium 权限（G-8）──────────────────────────
 *
 * 本应用不需要摄像头、麦克风、定位或通知。默认全部拒绝，只保留明确的
 * 剪贴板读取（复制诊断信息/环境信息等纯用户主动动作）。
 */

const ALLOWED_PERMISSIONS = new Set(['clipboard-read'])

/** @param {string} permission */
function isPermissionAllowed(permission) {
  return ALLOWED_PERMISSIONS.has(String(permission || ''))
}

/* ── 第二层：IPC 通道的产品边界 ─────────────────────────────────────
 *
 * 背景：`index.js` 注册了 130 多个通道，此前只有 `cadre-sync:*` 一处按角色
 * 分支（`if (edition === 'cadre') registerCadreSyncIpc(...)`）。那个写法本身没错，
 * 问题是它**默认开放**：以后新增一个"只有辅导员该有"的通道时，作者什么都不做，
 * 班干部端就自动获得了它，而且没有任何地方会提示这件事。
 *
 * 所以这里给一张显式的表：**表里没有的通道，两端都能调**。
 * 这不是"白名单"（那会把 130 个通道全列一遍、然后必然有漏掉的），
 * 而是"差异清单"——只有真正按产品分叉的通道才需要出现在这里。
 *
 * 判据（写死在这里，避免每个模块自己解释一遍）：一条通道属于某个产品，
 * 当且仅当它做的事**只在该产品里有意义**（例如班内同步服务只存在于班干部端）。
 * 两端都需要的功能（备份、恢复出厂、诊断包、附件、界面锁）一律不列——
 * `AGENTS.md` §10 要求两端功能一致，把它们挡掉等于为了"看起来更安全"制造功能缺失。
 */
const CHANNEL_EDITIONS = Object.freeze({
  // 班内局域网同步（ADR-011）：辅导员端没有这个概念，通道也不注册。
  'cadre-sync': ['cadre']
})

/**
 * 这条通道在当前产品形态下能不能被调用。
 *
 * 匹配规则：`cadre-sync` 同时命中 `cadre-sync` 与 `cadre-sync:init`；
 * 取**最长**前缀，这样以后加 `cadre-sync:debug` 这类子域时不会被更短的键误判。
 *
 * @param {'counselor'|'cadre'|string} edition
 * @param {string} channel
 * @returns {boolean}
 */
function isChannelAllowed(edition, channel) {
  const name = String(channel || '')
  if (!name) return false
  let matchedKey = ''
  for (const key of Object.keys(CHANNEL_EDITIONS)) {
    if (name === key || name.startsWith(`${key}:`)) {
      if (key.length > matchedKey.length) matchedKey = key
    }
  }
  if (!matchedKey) return true
  const allowed = /** @type {Record<string, readonly string[]>} */ (CHANNEL_EDITIONS)[matchedKey]
  return allowed.includes(String(edition || ''))
}

/* ── 第三层：打包后仍生效的调试开关（B-6，只留痕不改变行为）─────────
 *
 * `EDU_SMOKE` / `EDU_E2E` / `EDU_LLM_VERIFY` 在打包产物里也必须能生效：
 * `npm run smoke` / `smoke:cadre` 用 `--strict-package` 测的就是装出来的那个 exe，
 * 把开关在 `isPackaged` 时关掉，等于把"安装包真的能跑"这条唯一的验收路切断。
 *
 * 但不能让它无声无息：生产机上出现这些变量，说明有人在跑安装自检 / E2E，
 * 排查"为什么这台机器启动后自己退出"时，诊断日志里要能找到原因。
 */
/**
 * @param {{env?: Record<string, string|undefined>, isPackaged?: boolean}} [o]
 * @returns {string[]} 本次启动生效的调试开关名（开发模式恒为空）
 */
function detectLegacyEnvFlags({ env = process.env, isPackaged = false } = {}) {
  if (!isPackaged) return []
  const flags = []
  if (env.EDU_E2E === '1') flags.push('EDU_E2E')
  if (env.EDU_SMOKE === '1' || env.EDU_SMOKE === '2') flags.push('EDU_SMOKE')
  if (env.EDU_LLM_VERIFY === '1') flags.push('EDU_LLM_VERIFY')
  return flags
}

/**
 * 造一个带产品边界的 `ipcMain` 代理。
 *
 * 为什么用代理而不是在每个 register* 里各写一遍判断：
 *   · 注册点有 20 多处、handler 有 130 多个，逐个加判断必然漏；
 *   · 代理包住 `handle` 这一个入口，新增通道**默认**就受同一套规则约束；
 *   · 越权时不抛错、返回结构化结果——抛错会让渲染层弹一片红条，
 *     而"这个功能不在当前产品里"是正常情况，不是异常。
 *
 * 只代理 `handle`：全仓 `ipcMain` 只用了 `handle`（没有 `on` / `removeHandler`），
 * 所以这个对象可以直接替换原 `ipcMain` 传下去，不需要改任何注册函数。
 *
 * @param {{ipcMain: any, edition: string, onDenied?: (channel: string) => void}} o
 */
function createGuardedIpcMain({ ipcMain, edition, onDenied }) {
  const log = typeof onDenied === 'function' ? onDenied : () => {}
  return {
    /** @param {string} channel @param {Function} listener */
    handle(channel, listener) {
      return ipcMain.handle(channel, (/** @type {any} */ event, /** @type {any[]} */ ...args) => {
        if (!isChannelAllowed(edition, channel)) {
          log(channel)
          return {
            ok: false,
            code: 'edition-forbidden',
            reason: '这个功能不在当前产品形态内'
          }
        }
        return listener(event, ...args)
      })
    }
  }
}

module.exports = {
  isPermissionAllowed,
  ALLOWED_PERMISSIONS,
  CHANNEL_EDITIONS,
  isChannelAllowed,
  createGuardedIpcMain,
  detectLegacyEnvFlags
}
