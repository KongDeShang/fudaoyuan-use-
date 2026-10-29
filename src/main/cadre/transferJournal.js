/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

const path = require('path')
const fs = require('fs')

const SHA256_RE = /^[0-9a-f]{64}$/i

/** @param {any} value */
function text(value) {
  return String(value == null ? '' : value).trim()
}

/**
 * 传输状态与脱敏事件日志。
 * @param {{dir:string, now?:()=>string}} options
 */
function createTransferJournal({ dir, now = () => new Date().toISOString() }) {
  const root = path.join(dir, 'cadre-sync')
  const stateDir = path.join(root, 'blob-state')
  const journalFile = path.join(root, 'transfer-journal.jsonl')

  /** @param {string} sha256 */
  function statePath(sha256) {
    const sha = text(sha256).toLowerCase()
    return SHA256_RE.test(sha) ? path.join(stateDir, `${sha}.json`) : ''
  }

  function ensureDirs() {
    fs.mkdirSync(stateDir, { recursive: true })
  }

  /** @param {any} input */
  function normalize(input) {
    const sha256 = text(input?.sha256).toLowerCase()
    if (!SHA256_RE.test(sha256)) return null
    const totalBytes = Math.max(0, Number(input?.totalBytes) || 0)
    const chunkSize = Math.max(1, Number(input?.chunkSize) || 1024 * 1024)
    const verifiedOffsets = [...new Set((Array.isArray(input?.verifiedOffsets) ? input.verifiedOffsets : [])
      .map(Number)
      .filter((/** @type {number} */ offset) => Number.isInteger(offset) && offset >= 0 && offset < totalBytes))]
      .sort((a, b) => a - b)
    return {
      sha256,
      totalBytes,
      chunkSize,
      verifiedOffsets,
      sourceDeviceId: text(input?.sourceDeviceId),
      status: text(input?.status) || 'queued',
      errorCode: text(input?.errorCode),
      retryCount: Math.max(0, Number(input?.retryCount) || 0),
      createdAt: text(input?.createdAt) || now(),
      updatedAt: now()
    }
  }

  /** @param {any} input */
  function save(input) {
    const state = normalize(input)
    if (!state) return { ok: false, reason: '传输状态缺少合法 SHA' }
    ensureDirs()
    const target = statePath(state.sha256)
    const temp = `${target}.${process.pid}.tmp`
    try {
      fs.writeFileSync(temp, JSON.stringify(state, null, 2))
      fs.renameSync(temp, target)
      return { ok: true, state }
    } catch (error) {
      try { fs.rmSync(temp, { force: true }) } catch (_) {}
      return { ok: false, reason: (error && error.message) || String(error) }
    }
  }

  /** @param {string} sha256 */
  function load(sha256) {
    const target = statePath(sha256)
    if (!target) return null
    try {
      return normalize(JSON.parse(fs.readFileSync(target, 'utf8')))
    } catch (_) {
      return null
    }
  }

  function list() {
    if (!fs.existsSync(stateDir)) return []
    const out = []
    for (const name of fs.readdirSync(stateDir)) {
      if (!name.endsWith('.json')) continue
      const value = load(name.slice(0, -5))
      if (value) out.push(value)
    }
    return out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  }

  /** @param {string} sha256 @param {number} offset */
  function markVerified(sha256, offset) {
    const current = load(sha256)
    if (!current) return { ok: false, reason: '传输状态不存在' }
    const verifiedOffsets = [...new Set([...current.verifiedOffsets, Number(offset)])]
      .filter(Number.isInteger)
      .sort((a, b) => a - b)
    return save({ ...current, verifiedOffsets, status: 'transferring' })
  }

  /** @param {string} sha256 */
  function clear(sha256) {
    const target = statePath(sha256)
    if (!target) return { ok: false, reason: 'SHA 非法' }
    try {
      fs.rmSync(target, { force: true })
      return { ok: true }
    } catch (error) {
      return { ok: false, reason: (error && error.message) || String(error) }
    }
  }

  /** @param {any} input */
  function appendEvent(input) {
    ensureDirs()
    const event = {
      at: now(),
      type: text(input?.type).slice(0, 40),
      sha256: text(input?.sha256).toLowerCase(),
      bytes: Math.max(0, Number(input?.bytes) || 0),
      durationMs: Math.max(0, Number(input?.durationMs) || 0),
      sourceDeviceId: text(input?.sourceDeviceId).slice(0, 100),
      errorCode: text(input?.errorCode).slice(0, 80)
    }
    try {
      fs.appendFileSync(journalFile, `${JSON.stringify(event)}\n`)
      return { ok: true, event }
    } catch (error) {
      return { ok: false, reason: (error && error.message) || String(error) }
    }
  }

  function readEvents() {
    if (!fs.existsSync(journalFile)) return []
    const out = []
    for (const line of fs.readFileSync(journalFile, 'utf8').split(/\r?\n/)) {
      if (!line.trim()) continue
      try {
        const value = JSON.parse(line)
        if (value && typeof value === 'object') out.push(value)
      } catch (_) {}
    }
    return out
  }

  return { stateDir, journalFile, save, load, list, markVerified, clear, appendEvent, readEvents }
}

module.exports = { createTransferJournal }
