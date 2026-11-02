/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 试用状态的主进程副本（v2.8）。
 *
 * 试用记录原本只在渲染层 localStorage，主进程模型闸门看不到，
 * 于是「试用过期仍能下载 8B」无法在真正花钱的下载入口拦住。
 * 这里只保存渲染层同步过来的试用起止时间与设备标识，不参与 UI 判断；
 * 主进程用它判断当前是否仍有标准版试用额度。
 */

const fs = require('fs')
const path = require('path')
const { writeJsonAtomic } = require('./atomicWrite')

const TRIAL_FILE = 'trial.json'

/** @param {any} userDataDir */
function trialPath(userDataDir) {
  return path.join(userDataDir, TRIAL_FILE)
}

/** @param {any} userDataDir */
function readTrial(userDataDir, fsImpl = fs) {
  try {
    const raw = JSON.parse(fsImpl.readFileSync(trialPath(userDataDir), 'utf8'))
    if (!raw || typeof raw !== 'object') return null
    const startAt = Date.parse(raw.startAt)
    const endAt = Date.parse(raw.endAt)
    if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || endAt <= startAt) return null
    return {
      startAt: new Date(startAt).toISOString(),
      endAt: new Date(endAt).toISOString(),
      maxSeenTime: Math.max(0, Number(raw.maxSeenTime) || 0),
      deviceId: typeof raw.deviceId === 'string' ? raw.deviceId : ''
    }
  } catch (_) {
    return null
  }
}

/** @param {any} userDataDir
 * @param {any} info */
function writeTrial(userDataDir, info, fsImpl = fs) {
  const t = info && typeof info === 'object' ? info : {}
  const startAt = Date.parse(t.startAt)
  const endAt = Date.parse(t.endAt)
  if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || endAt <= startAt) {
    return { ok: false, error: '试用时间无效' }
  }
  // P0-7：endAt 由主进程封顶——从**首次落盘**的 startAt（锚点，不可回拨）起算
  // 30 天。渲染层把 endAt 改成未来时间也没用，锚点一旦写下就不随上报漂移。
  const TRIAL_DAYS = 30
  const existing = readTrial(userDataDir, fsImpl)
  const anchor = existing ? Date.parse(existing.startAt) : startAt
  const cappedEnd = Math.min(endAt, anchor + TRIAL_DAYS * 86400000)
  if (cappedEnd <= anchor) return { ok: false, error: '试用时间无效' }
  const data = {
    startAt: new Date(anchor).toISOString(),
    endAt: new Date(cappedEnd).toISOString(),
    // maxSeenTime 同样封顶：防"回拨时间续命"的同时防渲染层把它推到未来。
    maxSeenTime: Math.min(Math.max(0, Number(t.maxSeenTime) || 0), cappedEnd - 1),
    deviceId: typeof t.deviceId === 'string' ? t.deviceId : ''
  }
  try {
    fsImpl.mkdirSync(userDataDir, { recursive: true })
    writeJsonAtomic(trialPath(userDataDir), data, { fs: fsImpl })
    return { ok: true, ...data }
  } catch (error) {
    return { ok: false, error: (error && error.message) || String(error) }
  }
}

/** @param {any} userDataDir */
function trialStatus(userDataDir, nowMs = Date.now(), fsImpl = fs) {
  const t = readTrial(userDataDir, fsImpl)
  if (!t) return { active: false, expired: false, endAt: '' }
  const end = Date.parse(t.endAt)
  const seen = Math.max(Number(nowMs) || Date.now(), t.maxSeenTime || 0)
  if (seen >= end) return { active: false, expired: true, endAt: t.endAt }
  return {
    active: true,
    expired: false,
    endAt: t.endAt,
    daysLeft: Math.max(1, Math.ceil((end - seen) / 86400000))
  }
}

module.exports = { TRIAL_FILE, trialPath, readTrial, writeTrial, trialStatus }
