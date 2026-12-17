/**
 * 申请审批状态机（B2-3 · 2026-12-17）。
 *
 * 只测纯函数：谁能从哪个状态走到哪里、驳回是否强制原因、顺延是否到期、
 * 时间线怎么拼、学生能看到什么。写入路径（mutation / 日志 / 写闸门）
 * 由 tests/static/applicationsView.test.js 盯着。
 */
import { describe, it, expect } from 'vitest'
import {
  APPLICATION_TYPES,
  APPLICATION_STATUS,
  APPLICATION_ACTIONS,
  applicationPermissions,
  applicationStatusVariant,
  applicationStepsOf,
  applicationTimeline,
  applicationTitleOf,
  applyApplicationTransition,
  buildApplicationRecord,
  canTransition,
  canWithdrawApplication,
  isApplicationOverdue,
  isApplicationVisibleTo,
  overdueHint,
  stepLabelOf,
  validateApplicationForm
} from '../src/renderer/src/utils/applications.js'
import { ACCESS_MATRIX, COLLECTION_TO_MODULE } from '../src/renderer/src/features/accessControl.js'

function application(overrides = {}) {
  return {
    id: 'appl_1',
    type: APPLICATION_TYPES.LEAVE,
    reason: '回家参加亲属婚礼',
    studentNo: '2024001',
    studentName: '张三',
    className: '机械2401班',
    status: APPLICATION_STATUS.SUBMITTED,
    submittedAt: '2026-12-17T02:00:00.000Z',
    submittedBy: '张三',
    ...overrides
  }
}

describe('申请审批 · 角色与状态机', () => {
  it('班干部只能初审，不能终审', () => {
    expect(canTransition('submitted', APPLICATION_ACTIONS.CADRE_APPROVE, 'cadre')).toBe(true)
    expect(canTransition('cadre_approved', APPLICATION_ACTIONS.COUNSELOR_APPROVE, 'cadre')).toBe(false)
    expect(canTransition('cadre_approved', APPLICATION_ACTIONS.COUNSELOR_REJECT, 'cadre')).toBe(false)
  })

  it('辅导员可以终审，也可以代初审（本机没有班干部会话）', () => {
    expect(canTransition('submitted', APPLICATION_ACTIONS.CADRE_APPROVE, 'counselor')).toBe(true)
    expect(canTransition('cadre_approved', APPLICATION_ACTIONS.COUNSELOR_APPROVE, 'counselor')).toBe(true)
    expect(canTransition('cadre_approved', APPLICATION_ACTIONS.COUNSELOR_REJECT, 'counselor')).toBe(true)
  })

  it('学生与未登录不能审核，只能撤回流程中的申请', () => {
    for (const action of [
      APPLICATION_ACTIONS.CADRE_APPROVE,
      APPLICATION_ACTIONS.CADRE_REJECT,
      APPLICATION_ACTIONS.COUNSELOR_APPROVE,
      APPLICATION_ACTIONS.COUNSELOR_REJECT
    ]) {
      expect(canTransition('submitted', action, 'student')).toBe(false)
      expect(canTransition('cadre_approved', action, 'anonymous')).toBe(false)
    }
    expect(canTransition('submitted', APPLICATION_ACTIONS.WITHDRAW, 'student')).toBe(true)
    expect(canTransition('cadre_approved', APPLICATION_ACTIONS.WITHDRAW, 'student')).toBe(true)
    expect(canTransition('approved', APPLICATION_ACTIONS.WITHDRAW, 'student')).toBe(false)
  })

  it('提交 → 初审 → 终审，每一步返回新状态与时间线节点', () => {
    const first = applyApplicationTransition(application(), APPLICATION_ACTIONS.CADRE_APPROVE, {
      role: 'cadre',
      actor: '李班长',
      at: '2026-12-17T03:00:00.000Z'
    })
    expect(first.ok).toBe(true)
    expect(first.patch.status).toBe(APPLICATION_STATUS.CADRE_APPROVED)
    expect(first.patch.cadreReviewedBy).toBe('李班长')
    expect(first.step.action).toBe('cadreApprove')
    expect(first.step.to).toBe('cadre_approved')
    expect(first.step.label).toBe('初审通过')

    const final = applyApplicationTransition(
      application({ status: APPLICATION_STATUS.CADRE_APPROVED }),
      APPLICATION_ACTIONS.COUNSELOR_APPROVE,
      { role: 'counselor', actor: '孔老师', at: '2026-12-17T04:00:00.000Z' }
    )
    expect(final.ok).toBe(true)
    expect(final.patch.status).toBe(APPLICATION_STATUS.APPROVED)
    expect(final.patch.approvedBy).toBe('孔老师')
    expect(final.patch.completedAt).toBe('2026-12-17T04:00:00.000Z')
  })

  it('驳回必须填原因，并记录是哪一步驳回的', () => {
    const noReason = applyApplicationTransition(application(), APPLICATION_ACTIONS.CADRE_REJECT, { role: 'cadre' })
    expect(noReason.ok).toBe(false)
    expect(noReason.reason).toContain('原因')

    const rejected = applyApplicationTransition(application(), APPLICATION_ACTIONS.CADRE_REJECT, {
      role: 'cadre',
      actor: '李班长',
      reason: '缺少请假起止时间'
    })
    expect(rejected.ok).toBe(true)
    expect(rejected.patch.status).toBe(APPLICATION_STATUS.REJECTED)
    expect(rejected.patch.rejectReason).toBe('缺少请假起止时间')
    expect(rejected.patch.rejectedStage).toBe('cadre')

    const finalReject = applyApplicationTransition(
      application({ status: APPLICATION_STATUS.CADRE_APPROVED }),
      APPLICATION_ACTIONS.COUNSELOR_REJECT,
      { role: 'counselor', reason: '与学院规定冲突' }
    )
    expect(finalReject.ok).toBe(true)
    expect(finalReject.patch.rejectedStage).toBe('counselor')
  })

  it('非法起点给出可读原因（不静默失败）', () => {
    const r = applyApplicationTransition(
      application({ status: APPLICATION_STATUS.APPROVED }),
      APPLICATION_ACTIONS.CADRE_APPROVE,
      { role: 'cadre' }
    )
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('已通过')
  })

  it('不修改传入的记录', () => {
    const row = application()
    applyApplicationTransition(row, APPLICATION_ACTIONS.CADRE_APPROVE, { role: 'cadre' })
    expect(row.status).toBe(APPLICATION_STATUS.SUBMITTED)
  })

  it('辅导员代初审的时间线节点写「代初审通过」', () => {
    const result = applyApplicationTransition(application(), APPLICATION_ACTIONS.CADRE_APPROVE, { role: 'counselor' })
    expect(result.step.label).toBe('代初审通过')
    expect(stepLabelOf({ action: 'cadreApprove', role: 'counselor' })).toBe('代初审通过')
    expect(stepLabelOf({ action: 'cadreApprove', role: 'cadre' })).toBe('初审通过')
  })

  it('撤回补丁带上本人学号（写闸门按它校验）', () => {
    const r = applyApplicationTransition(application(), APPLICATION_ACTIONS.WITHDRAW, { role: 'student', actor: '张三' })
    expect(r.ok).toBe(true)
    expect(r.patch.status).toBe(APPLICATION_STATUS.WITHDRAWN)
    expect(r.patch.studentNo).toBe('2024001')
    expect(canWithdrawApplication({ status: APPLICATION_STATUS.APPROVED })).toBe(false)
    expect(canWithdrawApplication({ status: APPLICATION_STATUS.CADRE_APPROVED })).toBe(true)
  })
})

describe('申请审批 · 表单、顺延与时间线', () => {
  it('表单校验：类型、原因必填，顺延时间格式与过期都拦得住', () => {
    expect(validateApplicationForm({ type: 'leave', reason: '' }).ok).toBe(false)
    expect(validateApplicationForm({ type: 'unknown', reason: '有事' }).errors).toContain('请选择申请类型')
    expect(validateApplicationForm({
      type: 'leave', reason: '有事', dueDate: '2099-12-31', dueTime: '18:00'
    }).ok).toBe(true)
    expect(validateApplicationForm({
      type: 'leave', reason: '有事', dueDate: '2020-01-01', dueTime: '18:00'
    }).ok).toBe(false)
    expect(validateApplicationForm({
      type: 'leave', reason: '有事', dueDate: '2099-12-31', dueTime: '25:00'
    }).errors.join('')).toContain('HH:mm')
    expect(validateApplicationForm({
      type: 'leave', reason: '有事', dueTime: '18:00'
    }).errors.join('')).toContain('同时选择')
  })

  it('新建记录带上学生、类型、顺延截止与提交时间', () => {
    const record = buildApplicationRecord({
      id: 'appl_9',
      form: { type: 'certificate', reason: '办助学贷款需要', dueDate: '2026-12-25', dueTime: '17:30' },
      student: { name: '张三', studentNo: '2024001', class: '机械2401班' },
      actor: '张三',
      now: new Date('2026-12-17T02:00:00.000Z')
    })
    expect(record).toMatchObject({
      id: 'appl_9',
      type: 'certificate',
      studentNo: '2024001',
      studentName: '张三',
      status: APPLICATION_STATUS.SUBMITTED,
      dueAt: '2026-12-25T17:30',
      submittedBy: '张三'
    })
  })

  it('顺延截止到期只提示，不自动通过', () => {
    const overdue = application({ dueAt: '2026-12-17T10:00' })
    expect(isApplicationOverdue(overdue, new Date('2026-12-17T02:00:00.000Z'))).toBe(true)
    expect(overdueHint(overdue, new Date('2026-12-17T02:00:00.000Z'))).toContain('不会自动通过')
    expect(isApplicationOverdue(application({ dueAt: '2026-12-20T10:00' }), new Date('2026-12-17T02:00:00.000Z'))).toBe(false)
    // 已有结论的申请不再提示到期
    expect(isApplicationOverdue(
      application({ dueAt: '2026-12-17T10:00', status: APPLICATION_STATUS.APPROVED }),
      new Date('2026-12-18T02:00:00.000Z')
    )).toBe(false)
  })

  it('时间线：提交节点由记录合成，处理节点来自 applicationSteps 并按时间排序', () => {
    const row = application()
    const steps = [
      { id: 's2', applicationId: 'appl_1', action: 'counselorApprove', role: 'counselor', at: '2026-12-17T05:00:00.000Z', label: '终审通过', actor: '孔老师' },
      { id: 's1', applicationId: 'appl_1', action: 'cadreApprove', role: 'cadre', at: '2026-12-17T03:00:00.000Z', label: '初审通过', actor: '李班长' },
      { id: 's3', applicationId: 'appl_2', action: 'withdraw', role: 'student', at: '2026-12-17T06:00:00.000Z', label: '撤回申请' }
    ]
    expect(applicationStepsOf(steps, 'appl_1').map(s => s.id)).toEqual(['s1', 's2'])
    expect(applicationTimeline(row, steps).map(n => n.label)).toEqual(['提交申请', '初审通过', '终审通过'])
  })

  it('标题与徽标有稳定口径', () => {
    expect(applicationTitleOf(application())).toBe('张三 · 请假（离校）')
    expect(applicationTitleOf({ id: 'appl_x', type: 'other' })).toBe('appl_x · 其他')
    expect(applicationStatusVariant('approved')).toBe('success')
    expect(applicationStatusVariant('rejected')).toBe('danger')
    expect(applicationStatusVariant('submitted')).toBe('warning')
  })
})

describe('申请审批 · 可见性与权限', () => {
  it('学生只看本人申请；班干部与辅导员看本班全部', () => {
    expect(isApplicationVisibleTo(application(), 'student', '2024001')).toBe(true)
    expect(isApplicationVisibleTo(application(), 'student', '2024002')).toBe(false)
    expect(isApplicationVisibleTo(application(), 'student', '')).toBe(false)
    expect(isApplicationVisibleTo(application(), 'cadre', '')).toBe(true)
    expect(isApplicationVisibleTo(application(), 'counselor', '')).toBe(true)
  })

  it('权限口径：学生可提交/撤回，班干部可初审，辅导员可终审', () => {
    expect(applicationPermissions('student')).toMatchObject({
      canCreate: true, canReviewCadre: false, canReviewFinal: false
    })
    expect(applicationPermissions('cadre')).toMatchObject({
      canCreate: true, canReviewCadre: true, canReviewFinal: false
    })
    expect(applicationPermissions('counselor')).toMatchObject({
      canCreate: true, canReviewCadre: true, canReviewFinal: true
    })
    expect(applicationPermissions('anonymous').canCreate).toBe(false)
  })

  it('访问矩阵与集合映射已登记', () => {
    expect(ACCESS_MATRIX.applications).toEqual(['counselor', 'cadre', 'student'])
    expect(COLLECTION_TO_MODULE.applications).toBe('applications')
    expect(COLLECTION_TO_MODULE.applicationSteps).toBe('applications')
  })
})
