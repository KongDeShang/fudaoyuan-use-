import { describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { syncCadreAccountFromOrgRecord } from '../src/renderer/src/utils/cadreAccountStore.js'
import { listCadreAccountsOfClass } from '../src/renderer/src/utils/cadreAccountStore.js'
import { ACCOUNT_STATUS } from '../src/renderer/src/utils/cadreAccounts.js'

const STUDENT = { id: 's1', name: '张伟', studentNo: '2024001', class: '机械2401班' }

function makeStore() {
  return reactive({
    students: [STUDENT],
    settings: {},
    markDirty: vi.fn(),
    addLog: vi.fn(),
    studentByName: (name) => [STUDENT].find((s) => s.name === name) || null
  })
}

describe('班团组织任职 → 班干部账号联动', () => {
  it('在任任职自动指定账号：组织=班级名，初始密码=学号', async () => {
    const store = makeStore()
    const result = await syncCadreAccountFromOrgRecord(store, {
      studentId: 's1',
      studentName: '张伟',
      position: '班长',
      startDate: '2026-09-01',
      endDate: ''
    }, 'upsert')
    expect(result.ok).toBe(true)
    const accounts = listCadreAccountsOfClass(store, '机械2401班')
    expect(accounts).toHaveLength(1)
    expect(accounts[0]).toMatchObject({
      studentNo: '2024001',
      position: '班长',
      organization: '机械2401班',
      status: ACCOUNT_STATUS.ACTIVE,
      mustChangePassword: true
    })
  })

  it('同一学生重复登记只更新职务，不产生第二条账号', async () => {
    const store = makeStore()
    await syncCadreAccountFromOrgRecord(store, { studentId: 's1', studentName: '张伟', position: '班长', endDate: '' })
    await syncCadreAccountFromOrgRecord(store, { studentId: 's1', studentName: '张伟', position: '团支书', endDate: '' })
    const accounts = listCadreAccountsOfClass(store, '机械2401班')
    expect(accounts).toHaveLength(1)
    expect(accounts[0].position).toBe('团支书')
  })

  it('任职结束 / 删除任职 → 停用对应账号（软性下线）', async () => {
    const store = makeStore()
    await syncCadreAccountFromOrgRecord(store, { studentId: 's1', studentName: '张伟', position: '班长', endDate: '' })

    await syncCadreAccountFromOrgRecord(store, {
      studentId: 's1', studentName: '张伟', position: '班长', endDate: '2027-06-30'
    }, 'upsert')
    expect(listCadreAccountsOfClass(store, '机械2401班')[0].status).toBe(ACCOUNT_STATUS.REVOKED)

    await syncCadreAccountFromOrgRecord(store, { studentId: 's1', studentName: '张伟', position: '班长' }, 'delete')
    expect(listCadreAccountsOfClass(store, '机械2401班')[0].status).toBe(ACCOUNT_STATUS.REVOKED)
  })

  it('名单里对不上学号时跳过，不凭空造账号', async () => {
    const store = makeStore()
    const result = await syncCadreAccountFromOrgRecord(store, {
      studentName: '不存在的人', position: '班长', endDate: ''
    })
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('学号')
    expect(listCadreAccountsOfClass(store, '机械2401班')).toHaveLength(0)
  })
})
