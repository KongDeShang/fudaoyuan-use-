/* ==================================================
 * 本地班干部工作平台 class-cadre-workbench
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

  function write(patch) {
    store.settings = { ...store.settings, [KEY]: { ...identity.value, ...patch } }
    store.markDirty?.('settings')
  }

  function nextId(prefix, list) {
    let n = list.length + 1
    while (list.some(item => item.id === `${prefix}-${n}`)) n += 1
    return `${prefix}-${n}`
  }

  function addMember(name) {
    const memberName = String(name || '').trim()
    if (!memberName) return { ok: false, reason: '请填写成员姓名' }
    if (identity.value.members.some(m => m.status === 'active' && m.name === memberName)) {
      return { ok: false, reason: '在任成员姓名不能重复' }
    }
    const member = {
      id: nextId('member', identity.value.members),
      name: memberName,
      status: 'active',
      joinedAt: new Date().toISOString()
    }
    write({ members: [...identity.value.members, member] })
    return { ok: true, member }
  }

  function leaveMember(memberId) {
    const members = identity.value.members.map(member =>
      member.id === memberId && member.status === 'active'
        ? { ...member, status: 'left', leftAt: new Date().toISOString() }
        : member
    )
    write({ members })
    return { ok: true }
  }

  function bindDevice(memberId, deviceName) {
    const member = identity.value.members.find(m => m.id === memberId && m.status === 'active')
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

  function revokeDevice(deviceId) {
    const devices = identity.value.devices.map(device =>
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
    const device = identity.value.devices.find(d => d.id === deviceId && d.status === 'active')
    if (!device) return false
    return identity.value.members.some(m => m.id === device.memberId && m.status === 'active')
  }

  return {
    members: computed(() => identity.value.members),
    devices: computed(() => identity.value.devices),
    addMember,
    leaveMember,
    bindDevice,
    revokeDevice,
    canWrite
  }
}
