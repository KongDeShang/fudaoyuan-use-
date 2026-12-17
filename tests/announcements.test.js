/**
 * 班级公告状态机（B2-1 · 2026-12-17）。
 *
 * 只测纯函数：谁能从哪个状态走到哪里、驳回是否强制原因、学生能看到什么。
 * 写入路径（mutation / 日志 / 回收站）由页面与既有 mutation 测试覆盖。
 */
import { describe, it, expect } from 'vitest'
import {
  ANNOUNCEMENT_STATUS,
  ANNOUNCEMENT_SCOPES,
  ANNOUNCEMENT_ACTIONS,
  ANNOUNCEMENT_STATUS_LABELS,
  canTransition,
  applyAnnouncementTransition,
  isAnnouncementVisibleTo,
  canEditAnnouncement,
  announcementStatusVariant,
  announcementTitleOf
} from '../src/renderer/src/utils/announcements.js'
import { ACCESS_MATRIX } from '../src/renderer/src/features/accessControl.js'

function draft(overrides = {}) {
  return {
    id: 'ann_1',
    title: '班会通知',
    content: '周三晚 7 点',
    scope: ANNOUNCEMENT_SCOPES.CLASS,
    status: ANNOUNCEMENT_STATUS.DRAFT,
    ...overrides
  }
}

describe('班级公告 · 状态机', () => {
  it('班干部只能提交，不能发布或驳回', () => {
    expect(canTransition('draft', 'submit', 'cadre')).toBe(true)
    expect(canTransition('pending', 'publish', 'cadre')).toBe(false)
    expect(canTransition('pending', 'reject', 'cadre')).toBe(false)
    expect(canTransition('published', 'withdraw', 'cadre')).toBe(true)
  })

  it('辅导员可以直接发布草稿，也可以审核后发布', () => {
    expect(canTransition('draft', 'publish', 'counselor')).toBe(true)
    expect(canTransition('pending', 'publish', 'counselor')).toBe(true)
    expect(canTransition('pending', 'reject', 'counselor')).toBe(true)
  })

  it('学生与未登录不能执行任何状态转换', () => {
    for (const action of Object.keys(ANNOUNCEMENT_ACTIONS)) {
      expect(canTransition('draft', action, 'student')).toBe(false)
      expect(canTransition('published', action, 'anonymous')).toBe(false)
    }
  })

  it('草稿 → 预览 → 待审核 → 已发布，每一步都返回新状态', () => {
    const row = draft()
    const preview = applyAnnouncementTransition(row, 'preview', { role: 'cadre', actor: '张伟' })
    expect(preview.ok).toBe(true)
    expect(preview.patch.status).toBe(ANNOUNCEMENT_STATUS.PREVIEW)

    const submitted = applyAnnouncementTransition(
      { ...row, status: ANNOUNCEMENT_STATUS.PREVIEW },
      'submit',
      { role: 'cadre', actor: '张伟', at: '2026-12-17T10:00:00.000Z' }
    )
    expect(submitted.ok).toBe(true)
    expect(submitted.patch.status).toBe(ANNOUNCEMENT_STATUS.PENDING)
    expect(submitted.patch.submittedBy).toBe('张伟')
    expect(submitted.patch.submittedAt).toBe('2026-12-17T10:00:00.000Z')

    const published = applyAnnouncementTransition(
      { ...row, status: ANNOUNCEMENT_STATUS.PENDING },
      'publish',
      { role: 'counselor', actor: '孔老师' }
    )
    expect(published.ok).toBe(true)
    expect(published.patch.status).toBe(ANNOUNCEMENT_STATUS.PUBLISHED)
    expect(published.patch.rejectReason).toBe('')
  })

  it('驳回必须填原因，并且写入状态与原因', () => {
    const noReason = applyAnnouncementTransition(
      { ...draft(), status: ANNOUNCEMENT_STATUS.PENDING },
      'reject',
      { role: 'counselor' }
    )
    expect(noReason.ok).toBe(false)
    expect(noReason.reason).toContain('原因')

    const rejected = applyAnnouncementTransition(
      { ...draft(), status: ANNOUNCEMENT_STATUS.PENDING },
      'reject',
      { role: 'counselor', reason: '缺少活动地点' }
    )
    expect(rejected.ok).toBe(true)
    expect(rejected.patch.status).toBe(ANNOUNCEMENT_STATUS.REJECTED)
    expect(rejected.patch.rejectReason).toBe('缺少活动地点')
  })

  it('非法起点给出可读原因（不静默失败）', () => {
    const r = applyAnnouncementTransition(
      { ...draft(), status: ANNOUNCEMENT_STATUS.PUBLISHED },
      'submit',
      { role: 'cadre' }
    )
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('已发布')
  })

  it('不修改传入的记录', () => {
    const row = draft()
    applyAnnouncementTransition(row, 'publish', { role: 'counselor' })
    expect(row.status).toBe(ANNOUNCEMENT_STATUS.DRAFT)
  })
})

describe('班级公告 · 可见性与编辑锁', () => {
  it('学生只看到「已发布 + 全班公开」', () => {
    expect(isAnnouncementVisibleTo(draft({ status: 'published', scope: 'class' }), 'student')).toBe(true)
    expect(isAnnouncementVisibleTo(draft({ status: 'published', scope: 'cadre' }), 'student')).toBe(false)
    expect(isAnnouncementVisibleTo(draft({ status: 'draft', scope: 'class' }), 'student')).toBe(false)
    expect(isAnnouncementVisibleTo(draft({ status: 'pending', scope: 'class' }), 'student')).toBe(false)
    expect(isAnnouncementVisibleTo(draft({ status: 'rejected', scope: 'class' }), 'student')).toBe(false)
  })

  it('班干部与辅导员能看到本班全部状态', () => {
    for (const status of Object.values(ANNOUNCEMENT_STATUS)) {
      expect(isAnnouncementVisibleTo(draft({ status }), 'cadre')).toBe(true)
      expect(isAnnouncementVisibleTo(draft({ status }), 'counselor')).toBe(true)
    }
  })

  it('待审核与已发布锁定编辑，驳回/撤回可再编辑', () => {
    expect(canEditAnnouncement({ status: 'draft' })).toBe(true)
    expect(canEditAnnouncement({ status: 'preview' })).toBe(true)
    expect(canEditAnnouncement({ status: 'rejected' })).toBe(true)
    expect(canEditAnnouncement({ status: 'withdrawn' })).toBe(true)
    expect(canEditAnnouncement({ status: 'pending' })).toBe(false)
    expect(canEditAnnouncement({ status: 'published' })).toBe(false)
  })

  it('状态徽标与标题有稳定口径', () => {
    expect(announcementStatusVariant('published')).toBe('success')
    expect(announcementStatusVariant('rejected')).toBe('danger')
    expect(announcementStatusVariant('pending')).toBe('warning')
    expect(ANNOUNCEMENT_STATUS_LABELS.pending).toBe('待辅导员审核')
    expect(announcementTitleOf({ title: '' , id: 'ann_9' })).toBe('ann_9')
  })
})

describe('班级公告 · 访问矩阵', () => {
  it('学生可进公告页（只读由页面与写闸门保证）', () => {
    expect(ACCESS_MATRIX.announcements).toEqual(['counselor', 'cadre', 'student'])
  })
})
