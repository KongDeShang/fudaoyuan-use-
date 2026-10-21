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
    // 房号信息一律不能丢：超 4 位、带后缀、带空格都要原样进 dormRoom
    expect(parseDormText('5号楼10301')).toEqual({ dormBuilding: '5号楼', dormRoom: '10301' })
    expect(parseDormText('5号楼202室')).toEqual({ dormBuilding: '5号楼', dormRoom: '202室' })
    expect(parseDormText('5号楼 202')).toEqual({ dormBuilding: '5号楼', dormRoom: '202' })
    expect(parseDormText('东区12号楼305')).toEqual({ dormBuilding: '东区12号楼', dormRoom: '305' })
    // 不是"号楼"写法的，整串归房号，楼号留空（由 build 跳过、保持原值）
    expect(parseDormText('3-412')).toEqual({ dormBuilding: '', dormRoom: '3-412' })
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

  it('同名学生拒绝，不猜第一个', () => {
    const dup = makeStore()
    dup.students = [...dup.students, { ...dup.students[0], id: 's1-copy' }]
    const plan = { tool: 'createAttendance', params: { studentName: '张伟', type: '请假', date: '2026-10-03' } }
    const r = validateWrite(dup, plan)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('同名')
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

  it('回归：只改一半宿舍时，另一半保持原样（不被清空）', () => {
    // 原实现无条件返回 {dormBuilding, dormRoom} 两个键，没提到的那半是空串
    // → 「把宿舍改成 202」会顺手把楼号清空。而确认卡跳过空值不显示它，
    // 用户看到"只改房号"、实际发生"楼号也没了"。
    const store = freshStore()
    const before = store.students.find(s => s.name === '张伟')
    expect(before.dormBuilding).toBe('2号楼') // 前置：这个学生本来住 2 号楼

    const plan = {
      tool: 'updateStudentField',
      params: { studentName: '张伟', field: null, fieldLabel: '宿舍', value: '', dorm: { dormBuilding: '', dormRoom: '202' } }
    }
    expect(applyWrite(store, plan).ok).toBe(true)
    const target = store.students.find(s => s.name === '张伟')
    expect(target.dormRoom).toBe('202')
    expect(target.dormBuilding).toBe(before.dormBuilding) // 没动
  })

  it('回归：确认卡显示的字段集 = 实际落库的字段集', () => {
    // 两者各维护一份字段列表时必然走偏：diff 里跳过空值、build 里却写空值。
    // 现在两边共用 tool.build 的输出，这条断言钉的就是"同一份字段集"。
    const store = freshStore()
    const params = { studentName: '张伟', field: null, fieldLabel: '宿舍', value: '', dorm: { dormBuilding: '', dormRoom: '202' } }
    const shown = diffRecord(store, { tool: 'updateStudentField', params }).map(d => d.field)
    expect(shown).toEqual(['dormRoom'])

    const r = applyWrite(store, { tool: 'updateStudentField', params })
    expect(Object.keys(r.undo.patch)).toEqual(shown)
  })

  it('没有可写字段时落库 / 确认卡都是空的（不会挂 undefined 字段）', () => {
    const store = freshStore()
    const plan = { tool: 'updateStudentField', params: { studentName: '张伟' } }
    expect(diffRecord(store, plan)).toEqual([])
    const r = applyWrite(store, plan)
    expect(r.ok).toBe(true)
    expect(store.students.find(s => s.name === '张伟')).not.toHaveProperty('undefined')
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

  it('WRITE_TOOLS 工具齐全且字段白名单覆盖必填', () => {
    // 任务 1 扩展后：核心 4 工具 + 领域 7 工具 + 课程设置
    expect(Object.keys(WRITE_TOOLS).sort()).toEqual([
      'createAttendance', 'createDiscipline', 'createFinance', 'createFocus',
      'createHonor', 'createLeave', 'createPcontact', 'createStay',
      'createTalk', 'createTask', 'updateCourseSetting', 'updateStudentField'
    ])
  })
})

/* ────────────────────────── ⑤ 领域写工具（任务 1 扩展） ────────────────────────── */

describe('writeTools.detectWriteIntent · 领域写工具', () => {
  const store = makeStore()

  it('识别荣誉（获得三好学生，级别校级）', () => {
    const r = detectWriteIntent('张伟获得校级三好学生', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createHonor')
    expect(r.params.studentName).toBe('张伟')
    expect(r.params.title).toBe('三好学生')
    expect(r.params.level).toBe('校级')
  })

  it('识别国家奖学金 → 国家级', () => {
    const r = detectWriteIntent('丁一获得国家奖学金', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createHonor')
    expect(r.params.title).toBe('国家奖学金')
    expect(r.params.level).toBe('国家级')
  })

  it('识别单项奖学金（精神文明）→ subtype 单独记', () => {
    const r = detectWriteIntent('李四评为院级精神文明奖学金', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createHonor')
    expect(r.params.type).toBe('单项奖学金')
    expect(r.params.subtype).toBe('精神文明奖学金')
  })

  it('荣誉查询不误触发（谁获得过三好学生）', () => {
    expect(detectWriteIntent('谁获得过三好学生', store)).toBeNull()
  })

  it('识别处分（原因提取）', () => {
    const r = detectWriteIntent('张伟因为旷课被记过', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createDiscipline')
    expect(r.params.type).toBe('记过')
    expect(r.params.reason).toContain('旷课')
  })

  it('识别贫困认定（A等）', () => {
    const r = detectWriteIntent('张伟认定为A等贫困生', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createFinance')
    expect(r.params.type).toBe('贫困认定')
    expect(r.params.level).toBe('A等')
  })

  it('识别助学金（国家励志）', () => {
    const r = detectWriteIntent('丁一获得国家励志助学金', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createFinance')
    expect(r.params.type).toBe('助学金')
    expect(r.params.level).toBe('国家励志助学金')
  })

  it('识别假期离校（去向+交通工具）', () => {
    const r = detectWriteIntent('张伟国庆假期离校去昆明，坐高铁', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createLeave')
    expect(r.params.status).toBe('离校')
    expect(r.params.destination).toContain('昆明')
    expect(r.params.transport).toBe('高铁')
  })

  it('识别假期留校（理由）', () => {
    const r = detectWriteIntent('李四暑假留校，因为考研备考', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createLeave')
    expect(r.params.status).toBe('留校')
    expect(r.params.stayReason).toContain('考研')
  })

  it('识别校外住宿（地址）', () => {
    const r = detectWriteIntent('王芳住校外翰林苑6栋', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createStay')
    expect(r.params.studentName).toBe('王芳')
    expect(r.params.address).toContain('翰林苑')
  })

  it('识别家长联系（方式+内容）', () => {
    const r = detectWriteIntent('联系张伟家长，就近期成绩与家长沟通', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createPcontact')
    expect(r.params.studentName).toBe('张伟')
    expect(r.params.content).toContain('成绩')
  })

  it('识别重点关注（一级心理）', () => {
    const r = detectWriteIntent('把张伟列入重点关注，一级，心理', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createFocus')
    // 口语说"一级"，存的必须是数据层的 L1：筛选、统计、预警规则
    // （alertRules 的 psych-l1）比的都是 L1/L2/L3。"一级"只是展示文案
    // （focusLevelLabel），写进记录里会让这条关注对整套规则隐形。
    expect(r.params.level).toBe('L1')
    expect(r.params.category).toBe('心理')
  })

  it('重点关注查询不误触发（哪些学生需要重点关注）', () => {
    expect(detectWriteIntent('哪些学生需要重点关注', store)).toBeNull()
  })

  it('「记一下：张伟离校回家」路由到离校而不是谈话', () => {
    const r = detectWriteIntent('记一下：张伟离校回家', store)
    expect(r).not.toBeNull()
    expect(r.tool).toBe('createLeave')
  })
})

describe('writeOps.validateWrite · 领域工具校验', () => {
  const store = makeStore()

  it('合法荣誉计划通过', () => {
    const plan = { tool: 'createHonor', params: { studentName: '张伟', title: '三好学生', level: '校级' } }
    expect(validateWrite(store, plan).ok).toBe(true)
  })

  it('缺荣誉名称拒绝', () => {
    const plan = { tool: 'createHonor', params: { studentName: '张伟', level: '校级' } }
    const r = validateWrite(store, plan)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('荣誉奖项')
  })

  it('领域工具关联学生必须存在（校外住宿地址不能给假学生）', () => {
    const plan = { tool: 'createStay', params: { studentName: '路人甲', address: '翰林苑' } }
    const r = validateWrite(store, plan)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('不在档案')
  })

  it('离校状态必须合法（不能填"在校"）', () => {
    const plan = { tool: 'createLeave', params: { studentName: '张伟', status: '在校' } }
    const r = validateWrite(store, plan)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('只能填')
  })

  it('资助缺等级拒绝', () => {
    const plan = { tool: 'createFinance', params: { studentName: '张伟', type: '贫困认定' } }
    const r = validateWrite(store, plan)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('等级')
  })
})

describe('writeOps.applyWrite · 领域工具落库', () => {
  function freshStore() {
    const s = makeStore()
    s.markDirty = (part) => { s.__dirty = s.__dirty || []; s.__dirty.push(part) }
    s.addLog = (entry) => { s.__logs = s.__logs || []; s.__logs.push(entry) }
    return s
  }

  it('荣誉落库并带 undo', () => {
    const store = freshStore()
    const before = store.honor.length
    const plan = { tool: 'createHonor', params: { studentName: '张伟', title: '三好学生', level: '校级' } }
    const r = applyWrite(store, plan)
    expect(r.ok).toBe(true)
    expect(store.honor.length).toBe(before + 1)
    expect(store.honor[store.honor.length - 1]).toMatchObject({ studentName: '张伟', title: '三好学生', level: '校级' })
    expect(store.__dirty).toContain('honor')
  })

  it('处分落库（description 自动生成）', () => {
    const store = freshStore()
    const before = store.discipline.length
    const plan = { tool: 'createDiscipline', params: { studentName: '张伟', type: '记过', reason: '旷课' } }
    const r = applyWrite(store, plan)
    expect(r.ok).toBe(true)
    const rec = store.discipline[store.discipline.length - 1]
    expect(rec.type).toBe('记过')
    expect(rec.description).toContain('旷课')
    expect(store.discipline.length).toBe(before + 1)
  })

  it('假期动向落库', () => {
    const store = freshStore()
    const plan = { tool: 'createLeave', params: { studentName: '丁一', status: '离校', destination: '昆明', transport: '高铁' } }
    const r = applyWrite(store, plan)
    expect(r.ok).toBe(true)
    const rec = store.leave[store.leave.length - 1]
    expect(rec).toMatchObject({ studentName: '丁一', status: '离校', destination: '昆明', transport: '高铁' })
  })

  it('校外住宿落库（endDate 留空 = 住宿中）', () => {
    const store = freshStore()
    const plan = { tool: 'createStay', params: { studentName: '王芳', address: '翰林苑6栋' } }
    const r = applyWrite(store, plan)
    expect(r.ok).toBe(true)
    const rec = store.stay[store.stay.length - 1]
    expect(rec.endDate).toBe('')
    expect(rec.address).toBe('翰林苑6栋')
  })
})

