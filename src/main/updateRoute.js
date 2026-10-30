/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 更新源路由（5.3.1 起）：按「安装形态 × 产品角色」决定这台机器该从哪个仓库、
 * 拉哪份 feed 更新。
 *
 * 背景：统一安装包（教育工作台）内置的 app-update.yml 来自辅导员配置（它 extends
 * 辅导员打包配置）。班委角色用它更新会去辅导员仓库下载辅导员安装包，装完角色
 * 翻转成辅导员（5.3.0 事故）。所以这里不再信任内置 app-update.yml 的地址，
 * 而是按机器状态路由：
 *
 *   1. 安装目录存在 edition.json → 这是统一包装的 → 永远用统一包 feed
 *      （同一仓库的 latest-unified.yml → edu-workbench-unified-setup.exe）。
 *      统一包安装器保留已有 edition.json，角色不会在更新中变。
 *   2. 没有 edition.json → 独立包 → 按 edition 走各自仓库的 latest.yml。
 *
 * 优先级仍低于用户自建更新源（EDU_UPDATE_URL / update-source.json），
 * 那部分逻辑在 autoUpdater.js 里。
 */

const editions = /** @type {any} */ (require('../shared/product-editions.json'))

const COUNSELOR_BASE = String(editions.counselor.updateBaseUrl || '')
const CADRE_BASE = String(editions.cadre.updateBaseUrl || '')
const UNIFIED = editions.unified || {}

/** 频道名 = feed 文件名（electron-updater generic provider 拉 {channel}.yml）。 */
const UNIFIED_CHANNEL = String(UNIFIED.updateChannel || 'latest-unified')

/**
 * @param {{edition?:string, unifiedMarker?:boolean}} o
 * @returns {{kind:'unified'|'counselor'|'cadre', url:string, channel:string, expectedFile:string, cacheDirName:string}|null}
 */
function resolveUpdateRoute({ edition = 'counselor', unifiedMarker = false } = {}) {
  if (unifiedMarker) {
    const url = String(UNIFIED.updateBaseUrl || COUNSELOR_BASE)
    if (!url) return null
    return {
      kind: 'unified',
      url,
      channel: UNIFIED_CHANNEL,
      expectedFile: String(UNIFIED.updateFile || 'edu-workbench-unified-setup.exe'),
      cacheDirName: String(UNIFIED.cacheDirName || 'edu-workbench-updater')
    }
  }
  if (edition === 'cadre') {
    if (!CADRE_BASE) return null
    return {
      kind: 'cadre',
      url: CADRE_BASE,
      channel: 'latest',
      expectedFile: 'class-cadre-workbench-setup.exe',
      cacheDirName: 'class-cadre-workbench-updater'
    }
  }
  if (!COUNSELOR_BASE) return null
  return {
    kind: 'counselor',
    url: COUNSELOR_BASE,
    channel: 'latest',
    expectedFile: 'edu-workbench-setup.exe',
    cacheDirName: 'edu-workbench-updater'
  }
}

/**
 * 校验某个生效中的更新源是否与路由预期一致。
 * 班委机器绝不允许连辅导员仓库；统一包机器必须走 latest-unified 频道。
 *
 * @param {{kind?:string, url?:string|null, channel?:string|null, expectedFile?:string, cacheDirName?:string}|null} route
 * @param {{url?:string|null, channel?:string|null}} effective
 * @returns {boolean}
 */
function routeMatches(route, { url = '', channel = 'latest' } = {}) {
  if (!route) return false
  const u = String(url || '').toLowerCase()
  const c = String(channel || 'latest').toLowerCase()
  if (route.kind === 'cadre') {
    return u.includes('fudaoyuan-cadre-releases') && !u.includes('/fudaoyuan-releases/')
  }
  if (route.kind === 'unified') {
    return u.includes('/fudaoyuan-releases/') && c === UNIFIED_CHANNEL.toLowerCase()
  }
  if (route.kind === 'counselor') {
    return u.includes('/fudaoyuan-releases/') && c !== UNIFIED_CHANNEL.toLowerCase()
  }
  return false
}

module.exports = { resolveUpdateRoute, routeMatches, UNIFIED_CHANNEL }
