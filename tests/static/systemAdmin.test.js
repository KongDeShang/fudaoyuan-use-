import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { ACCESS_MATRIX } from '../../src/renderer/src/features/accessControl.js'
import { ENROLL_STATUS } from '../../src/renderer/src/utils/constants/status.js'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const SYSTEM_ADMIN = read('../../src/renderer/src/views/SystemAdmin.vue')
const DOMAIN = read('../../src/renderer/src/domains/system-admin/domain.js')
const SETTINGS_VIEW = read('../../src/renderer/src/views/Settings.vue')
const HELP = read('../../src/renderer/src/views/HelpCenter.vue')
const APPOINTMENTS = read('../../src/renderer/src/views/CadreAppointments.vue')

describe('B3-3 · 系统管理分区与 admin 预留', () => {
  it('矩阵预留 admin 角色，系统管理域只给辅导员端', () => {
    expect(ACCESS_MATRIX['system-admin']).toEqual(['counselor', 'admin'])
    expect(DOMAIN).toContain("editions: ['counselor']")
    expect(DOMAIN).toContain('hidden: true')
    expect(DOMAIN).toContain("path: '/system-admin'")
  })

  it('系统管理覆盖账号 / 角色 / 班级 / 配置，保存走设置持久化并写日志', () => {
    for (const word of ['账号', '角色', '班级', '系统负责人', '班级联系人']) {
      expect(SYSTEM_ADMIN).toContain(word)
    }
    expect(SYSTEM_ADMIN).toContain("module: '系统管理'")
    expect(SYSTEM_ADMIN).toContain("action: '配置'")
    expect(SYSTEM_ADMIN).toContain('markDirty')
    expect(SETTINGS_VIEW).toContain('/system-admin')
    expect(SETTINGS_VIEW).toContain('系统管理')
  })
})

describe('B3-4 · 故障降级与联系人', () => {
  it('使用指南展示联系人、降级步骤与附件命名规范', () => {
    expect(HELP).toContain('系统负责人')
    expect(HELP).toContain('班级联系人')
    expect(HELP).toContain('故障降级步骤')
    expect(HELP).toContain('学期归档')
    expect(HELP).toContain('学号-姓名-材料名称')
  })
})

describe('B3-1 · 学籍异动与危险操作确认', () => {
  it('ENROLL_STATUS 追加转专业 / 入伍，旧值保持不变', () => {
    for (const old of ['在读', '休学', '毕业', '退学', '结业', '肄业', '转学', '开除', '保留学籍']) {
      expect(ENROLL_STATUS).toContain(old)
    }
    expect(ENROLL_STATUS).toContain('转专业')
    expect(ENROLL_STATUS).toContain('入伍')
  })

  it('班干部管理批量/删除/导出统一走 confirmDanger / confirmExport 与学期归档', () => {
    expect(APPOINTMENTS).toContain('confirmDanger')
    expect(APPOINTMENTS).not.toContain('ElMessageBox')
    expect(APPOINTMENTS).toContain('confirmExport')
    expect(APPOINTMENTS).toContain('ClassArchiveDialog')
    expect(APPOINTMENTS).toContain('exportRecycleList')
    expect(APPOINTMENTS).toContain('batchResetCadreAccountPasswords')
  })
})
