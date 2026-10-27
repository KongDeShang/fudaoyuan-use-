/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 辅导员工作平台 - 授权 IPC（1.1）
 *
 *   license:status   → { activated, tier, licenseInfo?, expiresAt?, reason? }
 *   license:activate → 输入激活码（可带空格/连字符）→ 验签 → 落盘 → 结果
 *
 * 依赖注入（userDataDir / nowIso），与 appIpc / reportIpc 同风格：
 * 探针能注册**同一份实现**去验真实的验签与落盘。
 */

const { activateLicense, licenseStatus } = require('./license')
const { writeTrial } = require('./trial')
const { deviceIdentity, sameDevice } = require('./deviceId')

/** @param {{ipcMain:any, assertTrusted:any, userDataDir:any, nowIso:any, product:any}} o */
function registerLicenseIpc({ ipcMain, assertTrusted, userDataDir, nowIso, product }) {
  ipcMain.handle('license:status', (/** @type {any} */ event) => {
    assertTrusted(event)
    try {
      return licenseStatus(userDataDir(), { product })
    } catch (error) {
      return { activated: false, tier: 'basic', reason: `授权状态读取失败：${(error && error.message) || error}` }
    }
  })

  ipcMain.handle('license:activate', (/** @type {any} */ event, /** @type {any} */ code) => {
    assertTrusted(event)
    // 激活码来自粘贴框：只去空白（base64url 的 '-' 是载荷合法字符，不能删），
    // 长度上限防超大载荷拖慢验签
    const clean = String(code || '').replace(/\s+/g, '')
    if (!clean) return { ok: false, reason: '激活码为空' }
    if (clean.length > 4096) return { ok: false, reason: '激活码过长，请检查粘贴内容' }
    try {
      return activateLicense(userDataDir(), clean, { nowIso, product })
    } catch (error) {
      return { ok: false, reason: `激活失败：${(error && error.message) || error}` }
    }
  })

  ipcMain.handle('license:device', (/** @type {any} */ event, /** @type {any} */ anchorParts) => {
    assertTrusted(event)
    try {
      // 现场采集设备指纹（不落盘）：试用记录用它防换机继承。
      // 回 { ok, fingerprint, parts } —— 渲染层读的是 d.fingerprint，
      // 之前这里回的是**裸字符串**，d.ok 恒为 undefined，
      // 于是真指纹一次都没进过试用记录（永远是占位 'local-browser'），
      // 防换机继承形同虚设。
      // anchorParts（试用记录里存的分量摘要）给了就顺手判"是不是同一台"，
      // 判据只在 deviceId.js 里写一份，渲染层只负责采纳结论与文案。
      const id = deviceIdentity()
      return { ok: true, ...id, match: sameDevice(anchorParts, id.parts) }
    } catch (error) {
      return { ok: false, reason: `设备指纹采集失败：${(error && error.message) || error}` }
    }
  })

  // 渲染层把试用记录同步到主进程，供模型下载闸门判断试用是否仍然有效。
  ipcMain.handle('license:syncTrial', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    try {
      return writeTrial(userDataDir(), payload)
    } catch (error) {
      return { ok: false, error: (error && error.message) || String(error) }
    }
  })
}

module.exports = { registerLicenseIpc }
