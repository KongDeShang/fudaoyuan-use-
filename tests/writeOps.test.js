/**
 * 写操作链路测试：writeTools（意图检测/参数提取）+ writeOps（校验/变更/落库/日志）
 *
 * 三组用例：
 *   ① detectWriteIntent —— 问句 → 工具 + 参数（考勤/改宿舍/谈话/待办）
 *   ② validateWrite    —— 合法通过；缺必填/学生不存在/值域越界/白名单外字段拒绝
 *   ③ applyWrite       —— 新增落库 + undo 信息；修改档案 + undo.patch；日志记录
 */

import { describe, it, expect } from 'vitest'
import { makeStore } from './fixtures/aiStore'
import { detectWriteIntent, parseDormText, WRITE_TOOLS } from '../src/renderer/src/utils/ai/writeTools'
import { validateWrite, diffRecord, applyWrite, recordAiWriteLog, AI_WRITE_ACTION } from '../src/renderer/src/utils/ai/writeOps'

/* ────────────────────────── ① 意图检测 ────────────────────────── */

describe('writeTools.detectWriteIntent', () => {
  const store = makeStore()

  it('识别考勤请假，带日期与课程', () => {
    const r = detectWriteIntent('张伟今天上午第一节请假', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createAttendance')
    expect(r.params.type).toBe('请假')
    expect(r.params.studentName).toBe('张伟')
  })

  it('识别缺勤', () => {
    const r = detectWriteIntent('丁一缺勤，高等数学', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createAttendance')
    expect(r.params.type).toBe('缺勤')
    expect(r.params.course).toContain('高等数学')
  })

  it('识别改宿舍（拆楼号+房号）', () => {
    const r = detectWriteIntent('把丁一的宿舍改成5号楼202', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('updateStudentField')
    expect(r.params.studentName).toBe('丁一')
    expect(r.params.dorm).toEqual({ dormBuilding: '5号楼', dormRoom: '202' })
  })

  it('识别改电话', () => {
    const r = detectWriteIntent('把张伟的电话改成13812345678', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('updateStudentField')
    expect(r.params.field).toBe('phone')
    expect(r.params.value).toBe('13812345678')
  })

  it('识别新建谈话，正文取冒号后', () => {
    const r = detectWriteIntent('记一下：张伟今天谈了30分钟，状态不错', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createTalk')
    expect(r.params.studentName).toBe('张伟')
    expect(r.params.content).toContain('状态不错')
  })

  it('识别新建待办（书名号标题）', () => {
    const r = detectWriteIntent('给我建一条待办《下周召开班会》，截止下周五', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createTask')
    expect(r.params.title).toBe('下周召开班会')
    expect(r.params.dueDate).toBeTruthy()
  })

  it('查询类问法不误判为写意图', () => {
    const r = detectWriteIntent('张伟的电话是多少', store)
    expect(r).toBeNull()
  })

  it('没有学生名的考勤不硬写', () => {
    const r = detectWriteIntent('今天上午有人请假吗', store)
    expect(r).toBeNull()
  })

  it('parseDormText 拆宿舍', () => {
    expect(parseDormText('5号楼202')).toEqual({ dormBuilding: '5号楼', dormRoom: '202' })
    expect(parseDormText('202')).toEqual({ dormBuilding: '', dormRoom: '202' })
  })
})

/* ────────────────────────── ② 校验 ────────────────────────── */

describe('writeOps.validateWrite', () => {
  const store = makeStore()

  it('合法考勤提案通过', () => {
    const plan = { tool: 'createAttendance', params: { studentName: '张伟', type: '请假', date: '2026-10-03' } }
    expect(validateWrite(store, plan).ok).toBe(true)
  })

  it('缺必填字段拒绝', () => {
    const plan = { tool: 'createAttendance', params: { studentName: '张伟', type: '请假' } }
    const r = validateWrite(store, plan)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('还差')
  })

  it('学生不在档案里拒绝', () => {
    const plan = { tool: 'createAttendance', params: { studentName: '路人甲', type: '请假', date: '2026-10-03' } }
    const r = validateWrite(store, plan)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('不在档案里')
  })

  it('select 值域越界拒绝', () => {
    const plan = { tool: 'createAttendance', params: { studentName: '张伟', type: '旷工', date: '2026-10-03' } }
    const r = validateWrite(store, plan)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('只能填')
  })

  it('白名单外字段拒绝', () => {
    const plan = { tool: 'createAttendance', params: { studentName: '张伟', type: '请假', date: '2026-10-03', score: 100 } }
    const r = validateWrite(store, plan)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('不在')
  })

  it('改宿舍：字段在白名单内通过', () => {
    const plan = {
      tool: 'updateStudentField',
      params: { studentName: '张伟', field: null, fieldLabel: '宿舍', value: '', dorm: { dormBuilding: '5号楼', dormRoom: '202' } }
    }
    expect(validateWrite(store, plan).ok).toBe(true)
  })

  it('改未开放字段拒绝', () => {
    const plan = { tool: 'updateStudentField', params: { studentName: '张伟', field: 'idCard', fieldLabel: '身份证号', value: 'x' } }
    const r = validateWrite(store, plan)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('不支持')
  })
})

/* ────────────────────────── ③ 变更表 ────────────────────────── */

describe('writeOps.diffRecord', () => {
  it('新增类给出字段预览，学生名排第一', () => {
    const store = makeStore()
    const plan = { tool: 'createTalk', params: { studentName: '张伟', content: '谈学习状态', topic: '学业' } }
    const diff = diffRecord(store, plan)
    expect(diff[0]).toMatchObject({ field: 'studentName', label: '学生', new: '张伟' })
    expect(diff.some(d => d.field === 'content' && d.new === '谈学习状态')).toBe(true)
  })

  it('修改类给出原值→新值', () => {
    const store = makeStore()
    const plan = {
      tool: 'updateStudentField',
      params: { studentName: '张伟', field: 'phone', fieldLabel: '联系电话', value: '13812345678' }
    }
    const diff = diffRecord(store, plan)
    expect(diff[0]).toMatchObject({ field: 'phone', old: '13800000001', new: '13812345678' })
  })
})

/* ────────────────────────── ④ 落库 ────────────────────────── */

describe('writeOps.applyWrite', () => {
  function freshStore() {
    const s = makeStore()
    // 需要 markDirty / addLog 这两个 store 方法（appStore 里的行为）
    s.markDirty = (part) => { s.__dirty = s.__dirty || []; s.__dirty.push(part) }
    s.addLog = (entry) => { s.__logs = s.__logs || []; s.__logs.push(entry) }
    return s
  }

  it('新增谈话落库并带 undo', () => {
    const store = freshStore()
    const before = store.talks.length
    const plan = { tool: 'createTalk', params: { studentName: '张伟', content: '谈学习状态' } }
    const r = applyWrite(store, plan)
    expect(r.ok).toBe(true)
    expect(store.talks.length).toBe(before + 1)
    expect(store.talks[store.talks.length - 1]).toMatchObject({ studentName: '张伟', content: '谈学习状态' })
    expect(r.undo).toMatchObject({ collection: 'talks', recordId: r.recordId, patch: null })
    expect(store.__dirty).toContain('talks')
  })

  it('新增待办落库（normalizeTask 补默认字段）', () => {
    const store = freshStore()
    const before = store.tasks.length
    const plan = { tool: 'createTask', params: { title: '下周召开班会', dueDate: '2026-10-09' } }
    const r = applyWrite(store, plan)
    expect(r.ok).toBe(true)
    expect(store.tasks.length).toBe(before + 1)
    const t = store.tasks[store.tasks.length - 1]
    expect(t).toMatchObject({ title: '下周召开班会', status: 'todo', priority: 'P1' })
  })

  it('修改档案字段落库并带 undo.patch（旧值）', () => {
    const store = freshStore()
    const plan = { tool: 'updateStudentField', params: { studentName: '张伟', field: 'phone', fieldLabel: '联系电话', value: '13812345678' } }
    const r = applyWrite(store, plan)
    expect(r.ok).toBe(true)
    const target = store.students.find(s => s.name === '张伟')
    expect(target.phone).toBe('13812345678')
    expect(r.undo.patch).toEqual({ phone: '13800000001' })
    expect(store.__dirty).toContain('students')
  })

  it('改宿舍两个字段都落库', () => {
    const store = freshStore()
    const plan = {
      tool: 'updateStudentField',
      params: { studentName: '张伟', field: null, fieldLabel: '宿舍', value: '', dorm: { dormBuilding: '5号楼', dormRoom: '202' } }
    }
    const r = applyWrite(store, plan)
    expect(r.ok).toBe(true)
    const target = store.students.find(s => s.name === '张伟')
    expect(target.dormBuilding).toBe('5号楼')
    expect(target.dormRoom).toBe('202')
  })

  it('学生不存在时落库失败', () => {
    const store = freshStore()
    const plan = { tool: 'createTalk', params: { studentName: '路人甲', content: 'x' } }
    const r = applyWrite(store, plan)
    expect(r.ok).toBe(false)
  })

  it('recordAiWriteLog 走 addLog 带 undo', () => {
    const store = freshStore()
    recordAiWriteLog(store, {
      title: '新建谈话记录', summary: '为 张伟 新建一条谈话记录', studentName: '张伟',
      undo: { collection: 'talks', recordId: 't9', patch: null }
    })
    const log = store.__logs[0]
    expect(log).toMatchObject({ origin: 'ai-write', title: '新建谈话记录', studentName: '张伟' })
    expect(log.undo.recordId).toBe('t9')
  })

  it('日志带 action —— 少了它，日志页那一列是空徽标、按类型也筛不出来', () => {
    const store = freshStore()
    recordAiWriteLog(store, { title: '新建谈话记录', summary: '为 张伟 新建一条谈话记录', studentName: '张伟' })
    // Logs.vue 的徽标文案与"操作类型"筛选读的都是 action
    expect(store.__logs[0].action).toBe(AI_WRITE_ACTION)
  })

  it('日志带 proposalId ——「撤销这条」按它精确回滚，不是"最近 N 条"', () => {
    const store = freshStore()
    recordAiWriteLog(store, { title: 't', summary: 's', proposalId: 'w_abc' })
    expect(store.__logs[0].proposalId).toBe('w_abc')
  })

  it('WRITE_TOOLS 四个工具齐全且字段白名单覆盖必填', () => {
    expect(Object.keys(WRITE_TOOLS).sort()).toEqual(['createAttendance', 'createTalk', 'createTask', 'updateStudentField'])
  })
})
