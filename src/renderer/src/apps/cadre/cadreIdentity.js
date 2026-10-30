/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { computed } from 'vue'

const KEY = 'cadreIdentity'

/** @param {Record<string, any>} store */
export function useCadreIdentity(store) {
  const identity = computed(() => {
    const value = store.settings?.[KEY]
    return value && typeof value === 'object'
      ? value
      : { members: [], devices: [] }
  })

  /** @param {any} patch */
  function write(patch) {
    store.settings = { ...store.settings, [KEY]: { ...identity.value, ...patch } }
    store.markDirty?.('settings')
  }

  /** @param {any} prefix @param {any} list */
  function nextId(prefix, list) {
    let n = list.length + 1
    while (list.some((/** @type {any} */ item) => item.id === `${prefix}-${n}`)) n += 1
    return `${prefix}-${n}`
  }

  /** @param {any} name @param {any} position @param {{lanName?:string, deviceId?:string}} [extra] */
  function addMember(name, position = '', extra = {}) {
    const memberName = String(name || '').trim()
    if (!memberName) return { ok: false, reason: '请填写成员姓名' }
    if (identity.value.members.some((/** @type {any} */ m) => m.status === 'active' && m.name === memberName)) {
      return { ok: false, reason: '在任成员姓名不能重复' }
    }
    const lanName = String(extra && extra.lanName || '').trim()
    const deviceId = String(extra && extra.deviceId || '').trim()
    if (deviceId && identity.value.members.some((/** @type {any} */ m) =>
      m.status === 'active' && m.deviceId === deviceId)) {
      return { ok: false, reason: '该设备已绑定其他成员' }
    }
    const member = {
      id: nextId('member', identity.value.members),
      name: memberName,
      position: String(position || '').trim(),
      status: 'active',
      joinedAt: new Date().toISOString(),
      lanName,
      deviceId,
      boundAt: lanName ? new Date().toISOString() : null
    }
    write({ members: [...identity.value.members, member] })
    return { ok: true, member }
  }

  /** Q-9：编辑成员（姓名/职务/在任状态/局域网名称）。 */
  /** @param {any} memberId @param {any} patch */
  function updateMember(memberId, patch = {}) {
    const target = identity.value.members.find((/** @type {any} */ m) => m.id === memberId)
    if (!target) return { ok: false, reason: '成员不存在' }
    const name = String(patch.name ?? target.name ?? '').trim()
    if (!name) return { ok: false, reason: '请填写成员姓名' }
    if (identity.value.members.some((/** @type {any} */ m) => m.id !== memberId && m.status === 'active' && m.name === name)) {
      return { ok: false, reason: '在任成员姓名不能重复' }
    }
    /** @type {any} */
    const next = { ...patch, name }
    if ('lanName' in patch) next.lanName = String(patch.lanName || '').trim()
    if ('deviceId' in patch) next.deviceId = String(patch.deviceId || '').trim()
    if (next.deviceId && identity.value.members.some((/** @type {any} */ m) =>
      m.id !== memberId && m.status === 'active' && m.deviceId === next.deviceId)) {
      return { ok: false, reason: '该设备已绑定其他成员' }
    }
    const members = identity.value.members.map((/** @type {any} */ m) =>
      m.id === memberId
        ? {
            ...m,
            ...next,
            updatedAt: new Date().toISOString(),
            boundAt: next.lanName ? (m.boundAt || new Date().toISOString()) : null
          }
        : m)
    write({ members })
    return { ok: true }
  }

  /** @param {any} memberId */
  function leaveMember(memberId) {
    const members = identity.value.members.map((/** @type {any} */ member) =>
      member.id === memberId && member.status === 'active'
        ? { ...member, status: 'left', leftAt: new Date().toISOString() }
        : member
    )
    write({ members })
    return { ok: true }
  }

  /** @param {any} memberId @param {any} deviceName */
  function bindDevice(memberId, deviceName) {
    const member = identity.value.members.find((/** @type {any} */ m) => m.id === memberId && m.status === 'active')
    if (!member) return { ok: false, reason: '只有仍在任的成员才能绑定设备' }
    const name = String(deviceName || '').trim()
    if (!name) return { ok: false, reason: '请填写设备名称' }
    const device = {
      id: nextId('device', identity.value.devices),
      memberId,
      name,
      status: 'active',
      boundAt: new Date().toISOString()
    }
    write({ devices: [...identity.value.devices, device] })
    return { ok: true, device }
  }

  /** @param {any} deviceId */
  function revokeDevice(deviceId) {
    const devices = identity.value.devices.map((/** @type {any} */ device) =>
      device.id === deviceId
        ? { ...device, status: 'revoked', revokedAt: new Date().toISOString() }
        : device
    )
    write({ devices })
    return { ok: true }
  }

  /**
   * 写权限：设备必须激活、其绑定成员也必须在任。
   * @param {string} deviceId
   */
  function canWrite(deviceId) {
    const device = identity.value.devices.find((/** @type {any} */ d) => d.id === deviceId && d.status === 'active')
    if (!device) return false
    return identity.value.members.some((/** @type {any} */ m) => m.id === device.memberId && m.status === 'active')
  }

  return {
    members: computed(() => identity.value.members),
    devices: computed(() => identity.value.devices),
    addMember,
    updateMember,
    leaveMember,
    bindDevice,
    revokeDevice,
    canWrite
  }
}
