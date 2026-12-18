import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 申请审批页（B2-3）的**源码守卫**。
 *
 * node 环境里 `.vue` 模板不渲染，这里钉的是"会复发的那一种错"：
 *   · 页面直接 push/splice 业务集合（绕过 mutation）；
 *   · 驳回不填原因就能提交、撤回不走二次确认；
 *   · 顺延到期被写成"自动通过"；
 *   · 学生能看到别人的申请（写闸门与可见性分叉）。
 * 行为本身由 tests/applications.test.js 的纯函数用例盯着。
 */
const VIEW = readFileSync(new URL('../../src/renderer/src/views/Applications.vue', import.meta.url), 'utf8')
const DOMAIN = readFileSync(new URL('../../src/renderer/src/domains/applications/domain.js', import.meta.url), 'utf8')
const REGISTER = readFileSync(new URL('../../src/renderer/src/registerDomains.js', import.meta.url), 'utf8')
const STORE = readFileSync(new URL('../../src/renderer/src/stores/appStore.js', import.meta.url), 'utf8')
const BACKUP = readFileSync(new URL('../../src/renderer/src/utils/backup.js', import.meta.url), 'utf8')

describe('申请审批 · 数据写入', () => {
  it('两个集合都从 store 读写，写入走 mutation', () => {
    expect(VIEW).toContain('store.applications')
    expect(VIEW).toContain('store.applicationSteps')
    expect(VIEW).toContain("collection: 'applications'")
    expect(VIEW).toContain("collection: 'applicationSteps'")
    expect(VIEW).toContain('mutation.createRecord')
    expect(VIEW).toContain('mutation.applyBatch')
  })

  it('页面不直接改数组', () => {
    expect(VIEW).not.toMatch(/store\.applications[^\n]*\.(push|splice)\(/)
    expect(VIEW).not.toMatch(/store\.applicationSteps[^\n]*\.(push|splice)\(/)
  })

  it('一次状态转换把申请与时间线节点整批原子提交', () => {
    expect(VIEW).toContain('expectedRevision: row.revision')
    expect(VIEW).toContain('applyApplicationTransition')
    expect(VIEW).toContain("type: 'update'")
    expect(VIEW).toContain("type: 'create'")
  })
})

describe('申请审批 · 驳回与撤回', () => {
  it('驳回必须填写原因，前后端同一句提示', () => {
    expect(VIEW).toContain('驳回必须填写原因')
    expect(VIEW).toContain('submitReject')
    expect(VIEW).toContain('rejectReason')
  })

  it('撤回要二次确认，且只撤回本人流程中的申请', () => {
    expect(VIEW).toContain('confirmDanger')
    expect(VIEW).toContain('canWithdrawApplication')
    expect(VIEW).toContain('APPLICATION_ACTIONS.WITHDRAW')
  })

  it('顺延到期只提示，不自动通过', () => {
    expect(VIEW).toContain('overdueHint')
    expect(VIEW).not.toMatch(/setTimeout[\s\S]{0,160}counselorApprove/)
    expect(VIEW).not.toContain('自动通过申请')
  })
})

describe('申请审批 · 角色边界', () => {
  it('学生只看到本人申请，页面用可见性纯函数过滤', () => {
    expect(VIEW).toContain('isApplicationVisibleTo')
    expect(VIEW).toContain('viewerStudentNo')
  })

  it('页面不做产品判断，只用角色能力', () => {
    expect(VIEW).not.toContain('__APP_EDITION__')
    expect(VIEW).not.toContain('isCadre')
    expect(VIEW).toContain('viewerRole()')
    expect(VIEW).toContain('applicationPermissions')
  })

  it('写闸门：学生只能提交/撤回本人的申请，时间线只允许本人写「撤回」', () => {
    expect(STORE).toContain("collection === 'applications' || collection === 'applicationSteps'")
    expect(STORE).toContain("=== 'withdraw'")
  })

  it('两个集合随备份与快照走', () => {
    expect(BACKUP).toContain("'applications', 'applicationSteps'")
    expect(STORE).toContain('applications, applicationSteps')
  })
})

describe('申请审批 · 域注册', () => {
  it('域注册了路由，两个产品都可见', () => {
    expect(DOMAIN).toContain("id: 'applications'")
    expect(DOMAIN).toContain("path: '/applications'")
    expect(DOMAIN).toContain("editions: ['counselor', 'cadre']")
    expect(REGISTER).toContain("import './domains/applications/domain'")
  })
})
