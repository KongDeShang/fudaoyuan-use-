/* ==================================================
 * 辅导员工作平台 edu-workbench — 班干部端班委交接包
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * M-2：`.ewclass` 设备签名密钥。
 *
 * - 私钥只落在本机用户数据目录的 `device-signing-key.json`，权限收紧为仅当前用户可读。
 * - 私钥不进入班级包、日志、诊断包、localStorage；只有主进程能读写。
 * - 公钥随 manifest.signature 一起进包；导入端验签只用它。
 * - 设备重装/换机后旧包验签会失败（公钥不同），导入端要给出「该包由已重装的设备导出」这类可读提示。
 */
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')

const FILE_NAME = 'device-signing-key.json'

/** 进程内缓存：同一进程只读一次盘。 @type {Map<string, {privateKey:string, publicKey:string, deviceId?:string}>} */
const cache = new Map()

/** @param {string} dir */
function keyPath(dir) {
  return path.join(String(dir || ''), FILE_NAME)
}

/** @param {string} dir @param {{privateKey?:string, publicKey?:string, deviceId?:string, alg?:string, createdAt?:string}} payload */
function writeKeyFile(dir, payload) {
  const file = keyPath(dir)
  fs.writeFileSync(file, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 })
  // Windows 上 mode 不一定生效：创建后再收紧一次权限（失败不阻塞，只是尽力而为）。
  try { fs.chmodSync(file, 0o600) } catch (_) { /* best-effort */ }
  return file
}

/**
 * 读取（或首次生成）设备签名密钥。
 * @param {string} dir 用户数据目录
 * @param {{deviceId?:string}} [options]
 * @returns {{ok:boolean, privateKey?:string, publicKey?:string, reason?:string}}
 */
function getOrCreateDeviceSigningKey(dir, options = {}) {
  const root = String(dir || '').trim()
  if (!root) return { ok: false, reason: '缺少用户数据目录' }
  const cached = cache.get(root)
  if (cached && cached.privateKey) {
    return { ok: true, privateKey: cached.privateKey, publicKey: cached.publicKey }
  }
  const file = keyPath(root)
  try {
    if (fs.existsSync(file)) {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (raw && typeof raw.privateKey === 'string' && raw.privateKey) {
        const entry = { privateKey: raw.privateKey, publicKey: String(raw.publicKey || ''), deviceId: raw.deviceId }
        cache.set(root, entry)
        return { ok: true, privateKey: entry.privateKey, publicKey: entry.publicKey }
      }
    }
  } catch (_) {
    // 损坏的钥匙文件：不覆盖旧文件，让它重新生成——但先备份现场，便于排查。
    try {
      if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.corrupt-${Date.now()}`)
    } catch (_) { /* ignore */ }
  }
  try {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
    const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
    const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString()
    fs.mkdirSync(root, { recursive: true })
    writeKeyFile(root, {
      alg: 'ed25519',
      privateKey: privatePem,
      publicKey: publicPem,
      deviceId: String(options.deviceId || ''),
      createdAt: new Date().toISOString()
    })
    const entry = { privateKey: privatePem, publicKey: publicPem, deviceId: String(options.deviceId || '') }
    cache.set(root, entry)
    return { ok: true, privateKey: privatePem, publicKey: publicPem }
  } catch (error) {
    return { ok: false, reason: `无法生成设备签名密钥：${(error && error.message) || error}` }
  }
}

/**
 * 备份设备签名密钥（导出到用户指定的文件路径）。私钥由调用方明确选择保存位置。
 * @param {string} dir @param {string} targetPath
 */
function backupDeviceSigningKey(dir, targetPath) {
  const root = String(dir || '').trim()
  const target = String(targetPath || '').trim()
  if (!root || !target) return { ok: false, reason: '缺少源目录或目标路径' }
  const file = keyPath(root)
  if (!fs.existsSync(file)) return { ok: false, reason: '本机还没有设备签名密钥' }
  try {
    fs.copyFileSync(file, target)
    return { ok: true, path: target }
  } catch (error) {
    return { ok: false, reason: `备份设备签名密钥失败：${(error && error.message) || error}` }
  }
}

/** 仅供测试清理。 */
function resetDeviceSigningKeyCache() {
  cache.clear()
}

module.exports = {
  FILE_NAME,
  keyPath,
  getOrCreateDeviceSigningKey,
  backupDeviceSigningKey,
  resetDeviceSigningKeyCache
}
