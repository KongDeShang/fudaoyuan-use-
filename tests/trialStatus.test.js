import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const { writeTrial, readTrial, trialStatus } = require('../src/main/trial.js')
const { licenseStatus } = require('../src/main/license.js')

let dir = ''

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'edu-trial-'))
})

afterEach(() => {
  try { rmSync(dir, { recursive: true, force: true }) } catch (_) {}
})

const trial = (endInMs, extra = {}) => ({
  startAt: new Date(Date.now() - 86400000).toISOString(),
  endAt: new Date(Date.now() + endInMs).toISOString(),
  maxSeenTime: Date.now(),
  deviceId: 'dev-a',
  ...extra
})

describe('主进程试用状态', () => {
  it('有效试用被主进程识别为 active', () => {
    expect(writeTrial(dir, trial(86400000)).ok).toBe(true)
    const st = trialStatus(dir)
    expect(st.active).toBe(true)
    expect(st.expired).toBe(false)
    expect(readTrial(dir).deviceId).toBe('dev-a')
  })

  it('到期试用标记 expired，不再给标准额度', () => {
    writeTrial(dir, trial(-1000, { maxSeenTime: Date.now() }))
    const st = trialStatus(dir)
    expect(st.active).toBe(false)
    expect(st.expired).toBe(true)
  })

  it('无效时间不落盘', () => {
    expect(writeTrial(dir, { startAt: 'x', endAt: 'y' }).ok).toBe(false)
    expect(readTrial(dir)).toBeNull()
  })

  it('licenseStatus 会把试用状态一起交给模型闸门', () => {
    writeTrial(dir, trial(86400000))
    const st = licenseStatus(dir)
    expect(st.activated).toBe(false)
    expect(st.trialActive).toBe(true)
    expect(st.trialEndAt).toBeTruthy()
  })

  it('P0-7：endAt 被主进程封顶在锚点 + 30 天——渲染层改未来时间无效', () => {
    // 首次落盘：锚点 = startAt（1 天前），声称 endAt = 90 天后
    expect(writeTrial(dir, trial(90 * 86400000)).ok).toBe(true)
    const capped = readTrial(dir)
    const capMs = Date.parse(capped.endAt) - Date.parse(capped.startAt)
    expect(capMs).toBeLessThanOrEqual(31 * 86400000)
    // 第二次上报：startAt 换成"今天"、endAt 再往后推 → 锚点不变，仍封顶
    expect(writeTrial(dir, trial(120 * 86400000)).ok).toBe(true)
    const again = readTrial(dir)
    const againCap = Date.parse(again.endAt) - Date.parse(again.startAt)
    expect(againCap).toBeLessThanOrEqual(31 * 86400000)
    // maxSeenTime 同样不会超过封顶后的 endAt
    expect(Number(again.maxSeenTime)).toBeLessThanOrEqual(Date.parse(again.endAt))
  })
})
