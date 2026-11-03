import { describe, it, expect } from 'vitest'
import {
  buildScope, keepRecord, scopedStoreForAi, resolveClassScope
} from '../src/renderer/src/ai-core/classScope'

/**
 * 班委端单班作用域（2026-11-03 缺陷批 2）——纯函数口径测试。
 *
 * 辅导员版构建（vitest 默认）下 resolveClassScope 恒为 null，这里用 buildScope /
 * keepRecord / scopedStoreForAi 直接钉过滤口径；cadre 版构建的集成行为由
 * tests/aiCadreScope.test.js 在 EDU_APP_EDITION=cadre 下验证。
 */

const scope = buildScope('计算机1班', [
  { name: '张伟', class: '计算机1班' },
  { name: '丁一', class: '计算机1班' },
  { name: '李四', class: '计算机2班' },
  { name: '王芳', class: '计算机2班' },
  { name: '无名', class: '' }
])

describe('buildScope', () => {
  it('名册只含绑定班学生', () => {
    expect([...scope.roster].sort()).toEqual(['丁一', '张伟'])
  })
})

describe('keepRecord（过滤口径矩阵）', () => {
  it('带 class 字段的记录：等于绑定班才保留（学生/班会/毕业生）', () => {
    expect(keepRecord({ name: '张伟', class: '计算机1班' }, scope)).toBe(true)
    expect(keepRecord({ name: '李四', class: '计算机2班' }, scope)).toBe(false)
    expect(keepRecord({ name: '无名', class: '' }, scope)).toBe(false) // 空班级不进任何绑定班视图
  })

  it('带 className 字段的记录：同 class 口径', () => {
    expect(keepRecord({ course: '高数', className: '计算机1班' }, scope)).toBe(true)
    expect(keepRecord({ course: '数电', className: '计算机2班' }, scope)).toBe(false)
    expect(keepRecord({ course: '自习', className: '' }, scope)).toBe(true) // 无班级信息不误伤
  })

  it('带 studentName 的记录：姓名须在本班名册', () => {
    expect(keepRecord({ studentName: '张伟', note: 'x' }, scope)).toBe(true)
    expect(keepRecord({ studentName: '李四', note: 'x' }, scope)).toBe(false)
    expect(keepRecord({ studentName: '', note: '全班集体记录' }, scope)).toBe(true) // 集体记录不误伤
  })

  it('既无班级也无 studentName 的记录：保留（政策/待办等非班级数据）', () => {
    expect(keepRecord({ title: '开学第一课' }, scope)).toBe(true)
    expect(keepRecord({ title: '完成学籍核对', status: 'todo' }, scope)).toBe(true)
    expect(keepRecord(null, scope)).toBe(true)
  })
})

describe('scopedStoreForAi（读侧代理）', () => {
  const raw = {
    students: [
      { name: '张伟', class: '计算机1班' },
      { name: '李四', class: '计算机2班' }
    ],
    talks: [
      { studentName: '张伟', note: 'a' },
      { studentName: '李四', note: 'b' },
      { studentName: '', note: '集体' }
    ],
    policy: [{ title: '评奖办法' }],
    settings: { userName: '王老师' },
    classOf: (/** @type {string} */ n) => (n === '张伟' ? '计算机1班' : '')
  }
  const wrapped = scopedStoreForAi(raw, scope)

  it('数组按单班口径过滤', () => {
    expect(wrapped.students.map((/** @type {any} */ s) => s.name)).toEqual(['张伟'])
    expect(wrapped.talks.map((/** @type {any} */ t) => t.studentName)).toEqual(['张伟', ''])
    expect(wrapped.policy.length).toBe(1) // 非班级记录不参与过滤
  })

  it('方法与对象属性原样透传（写链路不受代理影响）', () => {
    expect(wrapped.settings.userName).toBe('王老师')
    expect(wrapped.classOf('张伟')).toBe('计算机1班')
  })

  it('同一数组多次访问结果稳定（缓存身份一致）', () => {
    expect(wrapped.students).toBe(wrapped.students)
  })
})

describe('resolveClassScope', () => {
  it('辅导员版构建恒为 null（行为与现状一致）', () => {
    // vitest 默认以 counselor 版注入 __APP_EDITION__
    expect(resolveClassScope({ settings: {}, students: [] })).toBeNull()
    expect(resolveClassScope(null)).toBeNull()
  })
})
