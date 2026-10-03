/**
 * 大模型规划层测试：planning
 *
 * 覆盖：计划解析 / 实体对账（学生名规范化与拒绝）/ 计划校验 / 计划执行
 * （查询链聚合 + 写操作入确认队列 + 单条失败整体失败）。
 * 模型输出一律当不可信输入 —— 重点测"模型写错了会怎样"。
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeStore } from './fixtures/aiStore'
import {
  buildPlanPrompt, parsePlan, resolveStudentName, reconcileEntities,
  validatePlan, executePlan, planContract
} from '../src/renderer/src/utils/ai/planning'
import { pendingWrites } from '../src/renderer/src/utils/ai/writeConfirm'

/** 可用的假 store（带 logs / markDirty / addLog） */
function freshStore() {
  const s = makeStore()
  s.logs = []
  s.markDirty = (part) => { s.__dirty = s.__dirty || []; s.__dirty.push(part) }
  s.addLog = (entry) => { s.logs.unshift(entry) }
  return s
}

/** proposeWrite 内部 useAppStore() 需要 Pinia —— 直接 mock */
vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__mockStore
}))

/** ElMessage 需要 document（node 环境没有）—— 静默 mock */
vi.mock('element-plus', () => ({
  ElMessage: { success: () => {}, info: () => {} }
}))

beforeEach(() => {
  pendingWrites.value = []
  globalThis.__mockStore = freshStore()
})

describe('planning.parsePlan', () => {
  it('解析带围栏的计划 JSON', () => {
    const raw = '好的，计划如下：\n```json\n{"plan":{"queries":[{"op":"count","collection":"talks"}],"write":null}}\n```'
    const r = parsePlan(raw)
    expect(r.ok).toBe(true)
    expect(r.plan.queries).toHaveLength(1)
    expect(r.plan.queries[0]).toMatchObject({ op: 'count', collection: 'talks' })
    expect(r.plan.write).toBeNull()
  })

  it('解析不带围栏的计划 JSON（模型喜欢直接输出）', () => {
    const r = parsePlan('{"plan":{"queries":[],"write":{"tool":"createTalk","params":{"studentName":"张伟","content":"x"}}}}')
    expect(r.ok).toBe(true)
    expect(r.plan.write.tool).toBe('createTalk')
    expect(r.plan.queries).toEqual([])
  })

  it('没有 JSON → 拒绝', () => {
    const r = parsePlan('我理解不了这个问题')
    expect(r.ok).toBe(false)
  })

  it('没有 plan 对象 → 拒绝', () => {
    const r = parsePlan('{"queries":[]}')
    expect(r.ok).toBe(false)
  })

  it('queries 不是数组时按空处理，不抛异常', () => {
    const r = parsePlan('{"plan":{"queries":"oops","write":null}}')
    expect(r.ok).toBe(true)
    expect(r.plan.queries).toEqual([])
  })
})

describe('planning.resolveStudentName（实体对账核心）', () => {
  const students = [
    { name: '张伟' }, { name: '张伟杰' }, { name: '张敏' }, { name: '李伟' }
  ]

  it('精确匹配返回档案里的真实名', () => {
    const r = resolveStudentName('张伟', students)
    expect(r.ok).toBe(true)
    expect(r.name).toBe('张伟')
  })

  it('模型写漏字 → 唯一包含可安全补全（"张伟"→"张伟杰"）', () => {
    const list = [{ name: '张伟杰' }, { name: '李伟' }]
    const r = resolveStudentName('张伟', list)
    expect(r.ok).toBe(true)
    expect(r.name).toBe('张伟杰')
  })

  it('模糊匹配到多人 → 拒绝并给候选', () => {
    const r = resolveStudentName('小张', students)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('多人')
    expect(r.candidates.length).toBe(3)
  })

  it('同姓唯一候选可解析（不猜但能用）', () => {
    const list = [{ name: '李伟' }, { name: '张伟' }]
    const r = resolveStudentName('小张', list)
    expect(r.ok).toBe(true)
    expect(r.name).toBe('张伟')
  })

  it('学生不存在 → 拒绝', () => {
    const r = resolveStudentName('马娜', students)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('不在学生档案')
  })
})

describe('planning.reconcileEntities', () => {
  it('写操作的学生名规范化为档案真实名', () => {
    const plan = { queries: [], write: { tool: 'createTalk', params: { studentName: '张伟', content: '谈状态' } } }
    const r = reconcileEntities(plan, globalThis.__mockStore)
    expect(r.ok).toBe(true)
    expect(r.plan.write.params.studentName).toBe('张伟')
  })

  it('模型把"张伟"写成"张伟杰"且档案唯一 → 用档案名替换', () => {
    // makeStore 只有张伟，没有张伟杰；这里用"张"+"唯一"验证替换
    const store = globalThis.__mockStore
    const plan = { queries: [], write: { tool: 'createTalk', params: { studentName: '张', content: 'x' } } }
    const r = reconcileEntities(plan, store)
    expect(r.ok).toBe(true)
    // 张姓唯一候选：档案里只有张伟一个张姓
    expect(r.plan.write.params.studentName).toBe('张伟')
  })

  it('写操作指向不存在的学生 → 整体拒绝（不让幻觉落库）', () => {
    const plan = { queries: [], write: { tool: 'createTalk', params: { studentName: '马娜', content: 'x' } } }
    const r = reconcileEntities(plan, globalThis.__mockStore)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('马娜')
  })

  it('createTask 不带学生名，对账跳过', () => {
    const plan = { queries: [], write: { tool: 'createTask', params: { title: '某待办' } } }
    const r = reconcileEntities(plan, globalThis.__mockStore)
    expect(r.ok).toBe(true)
    expect(r.plan.write.params.title).toBe('某待办')
  })
})

describe('planning.validatePlan', () => {
  it('空计划（无查询无写）→ 拒绝', () => {
    const r = validatePlan({ queries: [], write: null }, globalThis.__mockStore)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('空')
  })

  it('坏查询（未登记集合）→ 拒绝', () => {
    const plan = { queries: [{ op: 'count', collection: 'student_passwords' }], write: null }
    const r = validatePlan(plan, globalThis.__mockStore)
    expect(r.ok).toBe(false)
  })

  it('未登记的写工具 → 拒绝', () => {
    const plan = { queries: [], write: { tool: 'dropDatabase', params: {} } }
    const r = validatePlan(plan, globalThis.__mockStore)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('未登记')
  })

  it('合法计划（查询+写）→ 通过', () => {
    const plan = {
      queries: [{ op: 'count', collection: 'talks' }],
      write: { tool: 'createTalk', params: { studentName: '张伟', content: '谈状态' } }
    }
    const r = validatePlan(plan, globalThis.__mockStore)
    expect(r.ok).toBe(true)
  })
})

describe('planning.executePlan', () => {
  it('查询链聚合：多条查询的行合并成一份答案', () => {
    const plan = {
      queries: [
        { op: 'count', collection: 'talks' },
        { op: 'groupCount', collection: 'talks', groupBy: 'studentName' }
      ],
      write: null
    }
    const r = executePlan(plan, globalThis.__mockStore)
    expect(r.ok).toBe(true)
    expect(r.lines.length).toBe(2)
    expect(r.lines[0]).toContain('3')
    expect(r.writeItem).toBeNull()
  })

  it('写操作入确认队列，不落库', () => {
    const before = globalThis.__mockStore.talks.length
    const plan = { queries: [], write: { tool: 'createTalk', params: { studentName: '张伟', content: '谈状态' } } }
    const r = executePlan(plan, globalThis.__mockStore, { msgId: 9 })
    expect(r.ok).toBe(true)
    expect(r.writeItem).not.toBeNull()
    expect(r.writeItem.status).toBe('pending')
    expect(r.writeItem.msgId).toBe(9)
    // 只入队，没落库
    expect(globalThis.__mockStore.talks.length).toBe(before)
  })

  it('查询+写混合：两样都返回', () => {
    const plan = {
      queries: [{ op: 'count', collection: 'talks' }],
      write: { tool: 'createTalk', params: { studentName: '张伟', content: 'x' } }
    }
    const r = executePlan(plan, globalThis.__mockStore)
    expect(r.ok).toBe(true)
    expect(r.lines.length).toBe(1)
    expect(r.writeItem).not.toBeNull()
  })

  it('任一条查询失败 → 整体失败，不让"半对半错"拼答案', () => {
    const plan = {
      queries: [
        { op: 'count', collection: 'talks' },
        { op: 'avg', collection: 'scores', valueField: 'password' } // 未登记字段
      ],
      write: null
    }
    const r = executePlan(plan, globalThis.__mockStore)
    expect(r.ok).toBe(false)
  })

  it('写操作校验不过 → 明确失败（不落库）', () => {
    // createAttendance 缺 date → validateWrite 失败
    const plan = {
      queries: [],
      write: { tool: 'createAttendance', params: { studentName: '张伟', type: '请假' } }
    }
    const r = executePlan(plan, globalThis.__mockStore)
    expect(r.ok).toBe(false)
    expect(r.stage).toBe('validate-write')
  })
})

describe('planning.buildPlanPrompt / planContract', () => {
  it('提示词包含查询操作与写工具清单', () => {
    const p = buildPlanPrompt('张伟这周谈话情况如何')
    expect(p).toContain('count')
    expect(p).toContain('createTalk')
    expect(p).toContain('张伟这周谈话情况如何')
  })

  it('契约展示已登记写工具', () => {
    const c = planContract()
    expect(c.capabilities).toContain('plan')
    expect(c.writeTools).toContain('createTask')
  })
})
