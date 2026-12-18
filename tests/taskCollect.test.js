/**
 * 任务收集（B2-2 · 2026-12-17）。
 *
 * 只测纯函数：截止判定、面向名单、重复提交判定、历史版本、汇总口径与访问矩阵。
 * 页面与 mutation 的接线由 tests/static/taskCollectView.test.js 盯着。
 */
import { describe, it, expect } from 'vitest'
import {
  TASK_AUDIENCE,
  TASK_SUBMISSION_STATUS,
  audienceStudents,
  beijingWallString,
  buildSubmissionRecord,
  buildSubmissionUpdate,
  buildWithdrawPatch,
  dueAtText,
  findActiveSubmission,
  findSubmission,
  isAssignedToStudent,
  isLateSubmission,
  isTaskClosed,
  missingRosterText,
  normalizeDueAt,
  parseRequiredFields,
  splitDueAt,
  summarizeTask,
  validateSubmissionForm
} from '../src/renderer/src/utils/taskCollect.js'
import { ACCESS_MATRIX, COLLECTION_TO_MODULE } from '../src/renderer/src/features/accessControl.js'

const STUDENTS = [
  { name: '张三', studentNo: '2024001', class: '机械2401班' },
  { name: '李四', studentNo: '2024002', class: '机械2401班' },
  { name: '王五', studentNo: '2024003', class: '机械2401班' }
]

function task(overrides = {}) {
  return {
    id: 'tcol_1',
    title: '寒假去向登记',
    dueAt: '2026-12-20T23:59',
    audience: TASK_AUDIENCE.CLASS,
    requiredFields: ['联系电话'],
    ...overrides
  }
}

function submission(overrides = {}) {
  return {
    id: 'tsub_1',
    collectionId: 'tcol_1',
    studentNo: '2024001',
    studentName: '张三',
    status: TASK_SUBMISSION_STATUS.SUBMITTED,
    submittedAt: '2026-12-18T02:00:00.000Z',
    updatedAt: '2026-12-18T02:00:00.000Z',
    values: { 联系电话: '13800000000' },
    ...overrides
  }
}

describe('任务收集 · 截止时间', () => {
  it('截止时间按北京时间比较，与本机时区无关', () => {
    // 北京时间 2026-12-20 23:59 = UTC 15:59
    expect(beijingWallString('2026-12-20T15:59:00.000Z')).toBe('2026-12-20T23:59')
    expect(isTaskClosed(task(), new Date('2026-12-20T15:58:00.000Z'))).toBe(false)
    expect(isTaskClosed(task(), new Date('2026-12-20T15:59:00.000Z'))).toBe(true)
    expect(isTaskClosed(task(), new Date('2026-12-21T01:00:00.000Z'))).toBe(true)
  })

  it('没设截止时间的任务永远不算截止', () => {
    expect(isTaskClosed({ id: 't', dueAt: '' })).toBe(false)
  })

  it('日期 + 时分合成截止串，非法输入返回空串', () => {
    expect(normalizeDueAt('2026-12-20', '23:59')).toBe('2026-12-20T23:59')
    expect(normalizeDueAt('2026-12-20', '')).toBe('2026-12-20T23:59')
    expect(normalizeDueAt('2026/12/20', '23:59')).toBe('')
    expect(normalizeDueAt('2026-12-20', '24:00')).toBe('')
    expect(splitDueAt('2026-12-20T08:30')).toEqual({ date: '2026-12-20', time: '08:30' })
    expect(dueAtText('2026-12-20T08:30')).toContain('北京时间')
  })

  it('迟交按首次提交时间判定', () => {
    expect(isLateSubmission(task(), submission({ submittedAt: '2026-12-20T15:59:30.000Z' }))).toBe(true)
    expect(isLateSubmission(task(), submission({ submittedAt: '2026-12-20T14:00:00.000Z' }))).toBe(false)
  })
})

describe('任务收集 · 面向对象与重复提交', () => {
  it('全班任务面向本班全部学生；指定学生只面向名单里的人', () => {
    const all = audienceStudents(task(), STUDENTS)
    expect(all.map(s => s.name)).toEqual(['张三', '李四', '王五'])
    const some = audienceStudents(task({ audience: TASK_AUDIENCE.SELECTED, audienceNames: ['李四'] }), STUDENTS)
    expect(some.map(s => s.name)).toEqual(['李四'])
    expect(isAssignedToStudent(task({ audience: TASK_AUDIENCE.SELECTED, audienceNames: ['李四'] }), STUDENTS[1], STUDENTS)).toBe(true)
    expect(isAssignedToStudent(task({ audience: TASK_AUDIENCE.SELECTED, audienceNames: ['李四'] }), STUDENTS[0], STUDENTS)).toBe(false)
  })

  it('同一任务同一学号：已撤回不算有效提交，重复提交按最新一条判断', () => {
    const list = [
      submission({ id: 'tsub_1', submittedAt: '2026-12-18T02:00:00.000Z' }),
      submission({
        id: 'tsub_2',
        submittedAt: '2026-12-19T02:00:00.000Z',
        updatedAt: '2026-12-19T02:00:00.000Z',
        status: TASK_SUBMISSION_STATUS.WITHDRAWN
      })
    ]
    expect(findSubmission(list, 'tcol_1', '2024001').id).toBe('tsub_2')
    expect(findActiveSubmission(list, 'tcol_1', '2024001')).toBe(null)
    expect(findActiveSubmission(list, 'tcol_1', '2024002')).toBe(null)
  })

  it('必填项解析去重，提交校验逐条给出原因', () => {
    expect(parseRequiredFields('联系电话、家庭住址, 联系电话')).toEqual(['联系电话', '家庭住址'])
    const bad = validateSubmissionForm(task(), { values: {} })
    expect(bad.ok).toBe(false)
    expect(bad.errors[0]).toContain('联系电话')
    const attach = validateSubmissionForm(
      task({ attachmentRequired: true }),
      { values: { 联系电话: '1' }, attachmentName: '' }
    )
    expect(attach.ok).toBe(false)
    expect(attach.errors.join('')).toContain('附件')
  })
})

describe('任务收集 · 提交与历史版本', () => {
  it('新建提交带上学生、任务与迟交标记', () => {
    const record = buildSubmissionRecord({
      task: task(),
      student: STUDENTS[0],
      id: 'tsub_9',
      form: { values: { 联系电话: '138' }, content: '已填' },
      actor: '张三',
      now: new Date('2026-12-18T02:00:00.000Z')
    })
    expect(record).toMatchObject({
      id: 'tsub_9', collectionId: 'tcol_1', studentNo: '2024001',
      status: 'submitted', late: false, content: '已填'
    })
    expect(record.history).toEqual([])
  })

  it('修改保留历史版本，并保留首次提交时间', () => {
    const existing = submission({ history: [] })
    const patch = buildSubmissionUpdate(existing, {
      task: task(),
      form: { values: { 联系电话: '139' }, content: '改了电话' },
      actor: '张三',
      now: new Date('2026-12-19T02:00:00.000Z')
    })
    expect(patch.values.联系电话).toBe('139')
    expect(patch.submittedAt).toBe(existing.submittedAt)
    expect(patch.history).toHaveLength(1)
    expect(patch.history[0].values.联系电话).toBe('13800000000')
    expect(patch.studentNo).toBe('2024001')
  })

  it('撤回后重新提交：沿用同一行，提交时间更新为重新提交时间', () => {
    const existing = submission({ status: TASK_SUBMISSION_STATUS.WITHDRAWN })
    const patch = buildSubmissionUpdate(existing, {
      task: task(),
      form: { values: { 联系电话: '137' } },
      now: new Date('2026-12-20T10:00:00.000Z')
    })
    expect(patch.status).toBe(TASK_SUBMISSION_STATUS.SUBMITTED)
    expect(patch.submittedAt).toBe('2026-12-20T10:00:00.000Z')
  })

  it('撤回补丁保留学生学号（班干部端写闸门要按它校验本人）', () => {
    const patch = buildWithdrawPatch(submission(), { now: new Date('2026-12-19T00:00:00.000Z') })
    expect(patch.status).toBe(TASK_SUBMISSION_STATUS.WITHDRAWN)
    expect(patch.studentNo).toBe('2024001')
  })
})

describe('任务收集 · 汇总口径', () => {
  it('已交 / 迟交 / 未交三类互斥，条数与名单一致', () => {
    const list = [
      submission({ id: 'tsub_1', studentNo: '2024001', submittedAt: '2026-12-18T02:00:00.000Z' }),
      submission({ id: 'tsub_2', studentNo: '2024002', submittedAt: '2026-12-20T16:10:00.000Z' })
    ]
    const summary = summarizeTask(task(), list, STUDENTS, new Date('2026-12-21T00:00:00.000Z'))
    expect(summary.counts).toEqual({ audience: 3, submitted: 2, late: 1, missing: 1 })
    expect(summary.missing.map(r => r.name)).toEqual(['王五'])
    expect(summary.late.map(r => r.name)).toEqual(['李四'])
    expect(summary.submitted.map(r => r.name)).toEqual(['张三', '李四'])
  })

  it('已撤回的提交不算已交', () => {
    const list = [submission({ status: TASK_SUBMISSION_STATUS.WITHDRAWN })]
    const summary = summarizeTask(task(), list, STUDENTS, new Date('2026-12-18T00:00:00.000Z'))
    expect(summary.counts.submitted).toBe(0)
    expect(summary.counts.missing).toBe(3)
  })

  it('催办文本只列未交名单，不做任何推送', () => {
    const text = missingRosterText([{ name: '王五', studentNo: '2024003' }], task())
    expect(text).toContain('寒假去向登记')
    expect(text).toContain('王五')
    expect(text).toContain('2024003')
    expect(missingRosterText([], task())).toContain('全部已交')
  })
})

describe('任务收集 · 访问矩阵', () => {
  it('学生可进任务收集页，但集合到模块的映射指向 task-collect', () => {
    expect(ACCESS_MATRIX['task-collect']).toEqual(['counselor', 'cadre', 'student'])
    expect(COLLECTION_TO_MODULE.taskSubmissions).toBe('task-collect')
    expect(COLLECTION_TO_MODULE.taskCollections).toBe('task-collect')
  })
})
