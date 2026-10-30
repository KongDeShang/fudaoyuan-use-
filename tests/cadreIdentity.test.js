import { describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { useCadreIdentity } from '../src/renderer/src/apps/cadre/cadreIdentity.js'

function makeStore() {
  return reactive({ settings: {}, markDirty: vi.fn() })
}

describe('E3 · 成员与设备身份', () => {
  it('在任成员姓名唯一，离任后同名可重新加入', () => {
    const identity = useCadreIdentity(makeStore())
    const a = identity.addMember('张三')
    expect(a.ok).toBe(true)
    expect(identity.addMember('张三')).toMatchObject({ ok: false, reason: expect.stringContaining('不能重复') })

    identity.leaveMember(a.member.id)
    expect(identity.members.value.find(m => m.id === a.member.id).status).toBe('left')
    expect(identity.addMember('张三').ok).toBe(true)
  })

  it('设备只有绑到在任成员后才能写入；离任即拒绝', () => {
    const identity = useCadreIdentity(makeStore())
    const member = identity.addMember('李四').member
    const device = identity.bindDevice(member.id, '李四的手机').device
    expect(identity.canWrite(device.id)).toBe(true)

    identity.leaveMember(member.id)
    expect(identity.canWrite(device.id)).toBe(false)
  })

  it('撤销设备后立即拒绝写入，离任成员不能绑新设备', () => {
    const identity = useCadreIdentity(makeStore())
    const member = identity.addMember('王五').member
    const device = identity.bindDevice(member.id, '王五的手机').device
    identity.revokeDevice(device.id)
    expect(identity.canWrite(device.id)).toBe(false)

    identity.leaveMember(member.id)
    expect(identity.bindDevice(member.id, '新设备')).toMatchObject({
      ok: false,
      reason: expect.stringContaining('仍在任')
    })
  })

  it('成员可记录局域网名称与设备标识，同设备不能绑定多个在任成员', () => {
    const identity = useCadreIdentity(makeStore())
    const a = identity.addMember('张三', '学习委员', { lanName: '张三 · 学习委员', deviceId: 'dev-a' })
    expect(a.member).toMatchObject({ lanName: '张三 · 学习委员', deviceId: 'dev-a' })
    expect(identity.addMember('李四', '班长', { lanName: '李四 · 班长', deviceId: 'dev-a' })).toMatchObject({
      ok: false,
      reason: expect.stringContaining('已绑定')
    })

    const b = identity.addMember('李四', '班长')
    expect(identity.updateMember(b.member.id, { lanName: '李四 · 班长', deviceId: 'dev-b' }).ok).toBe(true)
    expect(identity.members.value.find(m => m.id === b.member.id)).toMatchObject({
      lanName: '李四 · 班长',
      deviceId: 'dev-b'
    })
  })
})
