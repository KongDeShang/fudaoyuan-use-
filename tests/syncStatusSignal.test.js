// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  _resetSyncSignalForTest, beginSyncAttempt, completeSync, failSync, recordMonitorHello,
  syncSignal, syncStatusKind, syncStatusLabel, updateSyncSignal
} from '../src/renderer/src/apps/cadre/syncStatusSignal.js'

describe('班委同步状态（ADR-0015）', () => {
  beforeEach(() => _resetSyncSignalForTest())

  it('未绑定班级时明确显示未绑定', () => {
    expect(syncStatusKind()).toBe('not_joined')
    expect(syncStatusLabel()).toContain('尚未绑定')
  })

  it('正在同步、待主节点确认和其他成员同步是可区分状态', () => {
    updateSyncSignal({ running: true, classId: 'cls_1', sessions: [], conflicts: [] }, 2)
    syncSignal.monitorOnline = true
    beginSyncAttempt()
    expect(syncStatusKind()).toBe('syncing')
    expect(syncStatusLabel()).toContain('正在与主节点同步')

    completeSync({ pulled: 1 }, { remoteHead: { count: 3, updatedAt: new Date().toISOString() } })
    expect(syncStatusKind()).toBe('waiting_confirm')
    expect(syncStatusLabel()).toContain('待主节点确认')

    syncSignal.pending = 0
    recordMonitorHello({ head: { count: 4, updatedAt: new Date().toISOString() }, activity: { active: true } })
    expect(syncStatusKind()).toBe('syncing_other')
    expect(syncStatusLabel()).toContain('本机尚未参与')
  })

  it('主节点有新水位时显示本机尚未同步', () => {
    updateSyncSignal({ running: true, classId: 'cls_1', sessions: [], conflicts: [] }, 0)
    syncSignal.monitorOnline = true
    syncSignal.lastSuccessAt = '2026-10-30T00:00:00.000Z'
    syncSignal.monitorHeadAt = '2026-10-30T00:01:00.000Z'
    expect(syncStatusKind()).toBe('behind')
    expect(syncStatusLabel()).toContain('本机尚未同步')
  })

  it('主节点离线时不显示已是最新，并保留上次同步时间', () => {
    updateSyncSignal({ running: true, classId: 'cls_1', sessions: [], conflicts: [] }, 0)
    syncSignal.lastSuccessAt = '2026-10-30T00:00:00.000Z'
    beginSyncAttempt()
    failSync('连接超时', { monitorOffline: true })
    expect(syncStatusKind()).toBe('monitor_offline')
    expect(syncStatusLabel()).toContain('主节点离线')
    expect(syncStatusLabel()).not.toContain('已是最新')
  })

  it('M-8：被移出班级 / 会话过期有独立状态，不显示已是最新', () => {
    updateSyncSignal({ running: true, classId: 'cls_1', sessions: [], conflicts: [] }, 0)
    syncSignal.lastSuccessAt = '2026-10-30T00:00:00.000Z'
    failSync('设备已被移出班级，请重新加入', { code: 'DEVICE_REVOKED' })
    expect(syncStatusKind()).toBe('device_revoked')
    expect(syncStatusLabel()).toContain('已被移出班级')

    _resetSyncSignalForTest()
    updateSyncSignal({ running: true, classId: 'cls_1', sessions: [], conflicts: [] }, 0)
    failSync('会话已过期，请重新输入加入码', { code: 'SESSION_EXPIRED' })
    expect(syncStatusKind()).toBe('session_expired')
    expect(syncStatusLabel()).toContain('加入有效期已过')

    // 成功同步后清除「需要重新加入」标记（重新配对加入后的恢复路径）。
    completeSync({ pulled: 1 }, { remoteHead: { count: 1, updatedAt: new Date().toISOString() } })
    expect(syncSignal.needsRejoin).toBe(false)
    expect(syncSignal.errorCode).toBe('')
  })

  it('S3-1：班级不一致是独立状态，不误判为主节点离线', () => {
    updateSyncSignal({ running: true, classId: 'cls_1', sessions: [], conflicts: [] }, 0)
    syncSignal.lastSuccessAt = '2026-10-30T00:00:00.000Z'
    failSync('班级不一致，拒绝握手', { code: 'CLASS_MISMATCH' })
    expect(syncStatusKind()).toBe('class_mismatch')
    expect(syncStatusLabel()).toContain('班级不一致')
    expect(syncStatusLabel()).not.toContain('主节点离线')
    expect(syncStatusLabel()).not.toContain('已是最新')
  })
})

