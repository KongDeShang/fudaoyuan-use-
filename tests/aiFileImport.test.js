import { describe, it, expect } from 'vitest'
import {
  normalizeBuilding, normalizeRoom, resolveDormLocation,
  detectImportTarget, buildImportPlan
} from '../src/renderer/src/ai/import/plan'
import { toStoredMessages, loadMessages } from '../src/renderer/src/ai-core/conversation'

function table(headers, rows) {
  return { headers, rows, lines: rows.map((_, i) => i + 2) }
}

const STUDENTS = [{ name: '张伟' }, { name: '李娜' }, { name: '王五' }, { name: '赵六' }]

describe('AI 文件导入：目标模块识别', () => {
  it('宿舍名单表头与文件名识别为宿舍模块', () => {
    const r = detectImportTarget({
      headers: ['楼栋', '宿舍号', '姓名'],
      fileName: '23级宿舍名单.xlsx',
      userText: '导入宿舍',
      settings: {}
    })
    expect(r.collection).toBe('dorm')
    expect(r.ambiguous).toBe(false)
  })

  it('学生名单（学号/姓名）识别为学生模块', () => {
    const r = detectImportTarget({
      headers: ['学号', '姓名', '性别', '班级'],
      fileName: '学生花名册.xlsx',
      userText: '',
      settings: {}
    })
    expect(r.collection).toBe('students')
  })

  it('识别不出业务模块时，按上传文件原样生成材料计划，不改字段名', () => {
    const plan = buildImportPlan({
      table: table(['形象成绩', '加分说明', '未知列'], [['95', '原样值', '保留']]),
      fileName: '形象成绩.xlsx',
      collection: '',
      allowMaterial: true,
      existingRecords: []
    })
    expect(plan.kind).toBe('ready')
    expect(plan.collection).toBe('materials')
    expect(plan.material).toBe(true)
    expect(plan.plan.operations[0].record.content.columns).toEqual(['形象成绩', '加分说明', '未知列'])
    expect(plan.plan.operations[0].record.content.rows[0].values).toEqual(['95', '原样值', '保留'])
    expect(plan.plan.operations[0].record).not.toHaveProperty('studentNo')
  })

  it('只有姓名列且无模块线索时返回待确认候选', () => {
    const r = detectImportTarget({ headers: ['姓名'], fileName: '名单.xlsx', userText: '', settings: {} })
    expect(r.ambiguous).toBe(true)
    expect(r.candidates.length).toBeGreaterThan(1)
  })
})

describe('AI 文件导入：宿舍楼栋/房间/姓名清洗', () => {
  it('楼栋写法统一成「N号楼」并保留区名前缀', () => {
    expect(normalizeBuilding('1栋')).toBe('1号楼')
    expect(normalizeBuilding('1#')).toBe('1号楼')
    expect(normalizeBuilding('一号楼')).toBe('1号楼')
    expect(normalizeBuilding('1号')).toBe('1号楼')
    expect(normalizeBuilding('1')).toBe('1号楼')
    expect(normalizeBuilding('北区2栋')).toBe('北区2号楼')
    expect(normalizeBuilding(' ２ 号 楼 ')).toBe('2号楼')
  })

  it('房间号去掉前后缀与多余前导零', () => {
    expect(normalizeRoom('302室')).toBe('302')
    expect(normalizeRoom('0302')).toBe('302')
    expect(normalizeRoom('宿舍 302')).toBe('302')
    expect(normalizeRoom('302A')).toBe('302A')
  })

  it('房间号里带有楼栋时自动拆出楼栋', () => {
    expect(resolveDormLocation('', '1号楼302室')).toEqual({ building: '1号楼', room: '302' })
    expect(resolveDormLocation('', '2栋401')).toEqual({ building: '2号楼', room: '401' })
    expect(resolveDormLocation('', '1-302')).toEqual({ building: '1号楼', room: '302' })
    expect(resolveDormLocation('', '302')).toEqual({ building: '', room: '302' })
    const conflict = resolveDormLocation('2号楼', '1号楼302')
    expect(conflict.error).toContain('不一致')
  })
})

describe('AI 文件导入：宿舍名单整理与汇总', () => {
  it('长表按房间合并，处理格式不一致、缺字段、重复行、重复分配与不在名册的学生', () => {
    const plan = buildImportPlan({
      table: table(['楼栋', '宿舍号', '姓名'], [
        ['1号楼', '302室', '张伟'],
        ['1栋', '0302', '李娜'],
        ['一号楼', '302', '张伟'],
        ['2号楼', '401', '孙七'],
        ['1号楼', '', '赵六'],
        ['1号楼', '305', ''],
        ['2号楼', '401', '张伟']
      ]),
      fileName: '宿舍名单.xlsx',
      collection: 'dorm',
      students: STUDENTS,
      existingRecords: [],
      settings: {}
    })

    expect(plan.kind).toBe('ready')
    expect(plan.collection).toBe('dorm')
    expect(plan.stats).toMatchObject({
      totalRows: 7,
      added: 2,
      updated: 0,
      skipped: 4,
      failed: 2,
      duplicates: 2,
      warnings: 1,
      rooms: 2,
      students: 3
    })
    const room302 = plan.preparedRows.find((r) => r.room === '302')
    expect(room302.building).toBe('1号楼')
    expect(room302.members).toBe('张伟、李娜')
    expect(room302.capacity).toBe(4)
    expect(room302.status).toBe('正常')
    const room401 = plan.preparedRows.find((r) => r.room === '401')
    expect(room401.building).toBe('2号楼')
    expect(room401.members).toBe('孙七')

    const reasons = plan.skippedRows.map((r) => r.reason).join('\n')
    expect(reasons).toContain('重复：张伟')
    expect(reasons).toContain('重复分配：张伟 已在 1号楼302')
    expect(reasons).toContain('缺少宿舍号')
    expect(reasons).toContain('缺少学生姓名')
    expect(plan.warnings[0].message).toContain('孙七')
    expect(plan.summary).toContain('整理为 2 间宿舍、3 名学生')
    expect(plan.summary).toContain('新增 2 间')
    expect(plan.summary).toContain('失败 2')
    expect(plan.changes.length).toBe(2)
  })

  it('宽表（一间一行、成员用顿号分隔）可直接导入并保留舍长', () => {
    const plan = buildImportPlan({
      table: table(['楼栋', '房间号', '成员', '舍长'], [
        ['1号楼', '302', '张伟、李娜', '张伟'],
        ['1号楼', '303', '王五,赵六', '王五']
      ]),
      fileName: '宿舍表.xlsx',
      collection: 'dorm',
      students: STUDENTS,
      existingRecords: [],
      settings: {}
    })
    expect(plan.kind).toBe('ready')
    expect(plan.stats.added).toBe(2)
    expect(plan.stats.students).toBe(4)
    expect(plan.stats.warnings).toBe(0)
    expect(plan.preparedRows[0].members).toBe('张伟、李娜')
    expect(plan.preparedRows[0].leader).toBe('张伟')
  })

  it('与现有宿舍一致的行记为无变化，成员变化记为更新并给出前后对照', () => {
    const existing = [
      { id: 'd1', building: '1号楼', room: '302', capacity: 4, members: '张伟', leader: '张伟', status: '正常' },
      { id: 'd2', building: '2号楼', room: '401', capacity: 4, members: '王五', status: '正常' }
    ]
    const plan = buildImportPlan({
      table: table(['楼栋', '宿舍号', '姓名'], [
        ['1号楼', '302', '张伟'],
        ['1号楼', '302', '李娜'],
        ['2号楼', '401', '王五']
      ]),
      fileName: '宿舍名单.xlsx',
      collection: 'dorm',
      students: STUDENTS,
      existingRecords: existing,
      settings: {}
    })
    expect(plan.kind).toBe('ready')
    expect(plan.stats).toMatchObject({ added: 0, updated: 1, skipped: 1, unchanged: 1 })
    expect(plan.changes[0].label).toBe('1号楼302')
    expect(plan.changes[0].old).toContain('张伟')
    expect(plan.changes[0].new).toContain('张伟、李娜')
    expect(plan.skippedRows[0].reason).toContain('无需更新')
  })

  it('缺少楼栋时只询问统一楼栋这一项关键信息，不逐行补录', () => {
    const base = {
      table: table(['宿舍号', '姓名'], [['302', '张伟'], ['303', '李娜']]),
      fileName: '宿舍名单.xlsx',
      collection: 'dorm',
      students: STUDENTS,
      existingRecords: [],
      settings: {}
    }
    const first = buildImportPlan(base)
    expect(first.kind).toBe('questions')
    expect(first.questions.map((q) => q.key)).toEqual(['column:building', 'defaultBuilding'])
    expect(first.summary).toContain('不需要逐行补录')

    const second = buildImportPlan({ ...base, overrides: { defaultBuilding: '1号楼' } })
    expect(second.kind).toBe('ready')
    expect(second.stats.added).toBe(2)
    expect(second.preparedRows.every((r) => r.building === '1号楼')).toBe(true)
  })

  it('房间号自带楼栋时不再追问楼栋', () => {
    const plan = buildImportPlan({
      table: table(['宿舍', '姓名'], [['1号楼302', '张伟']]),
      fileName: '宿舍名单.xlsx',
      collection: 'dorm',
      students: STUDENTS,
      existingRecords: [],
      settings: {}
    })
    expect(plan.kind).toBe('ready')
    expect(plan.preparedRows[0].building).toBe('1号楼')
    expect(plan.preparedRows[0].room).toBe('302')
  })

  it('没有学生姓名列但有无法识别列时询问成员列；选择不导入成员后只录房间', () => {
    const tableData = table(['楼栋', '宿舍号', '备注'], [['1号楼', '302', '空房间']])
    const ask = buildImportPlan({
      table: tableData,
      fileName: '宿舍.xlsx',
      collection: 'dorm',
      students: STUDENTS,
      existingRecords: [],
      settings: {}
    })
    expect(ask.kind).toBe('questions')
    expect(ask.questions[0].key).toBe('column:members')
    expect(ask.questions[0].options[0].value).toBe('__none__')

    const done = buildImportPlan({
      table: tableData,
      fileName: '宿舍.xlsx',
      collection: 'dorm',
      overrides: { memberNone: true },
      students: STUDENTS,
      existingRecords: [],
      settings: {}
    })
    expect(done.kind).toBe('ready')
    expect(done.stats.added).toBe(1)
    expect(done.stats.students).toBe(0)
    expect(done.preparedRows[0].members).toBe('')
  })
})

describe('AI 文件导入：通用模块与持久化', () => {
  it('其他名单类模块复用同一套映射与计划（待办）', () => {
    const plan = buildImportPlan({
      table: table(['标题', '截止日期', '优先级'], [['交学期总结', '2026-10-30', 'P1']]),
      fileName: '待办.csv',
      collection: 'tasks',
      students: [],
      existingRecords: [],
      settings: {}
    })
    expect(plan.kind).toBe('ready')
    expect(plan.stats.added).toBe(1)
    expect(plan.summary).toContain('待办')
    expect(plan.changes[0].label).toContain('交学期总结')
  })

  it('通用模块缺少必填列时只询问对应列', () => {
    const plan = buildImportPlan({
      table: table(['备注'], [['x']]),
      fileName: '待办.csv',
      collection: 'tasks',
      students: [],
      existingRecords: [],
      settings: {}
    })
    expect(plan.kind).toBe('questions')
    expect(plan.questions.some((q) => q.key === 'column:title')).toBe(true)
  })

  it('文件导入卡片可随会话落盘并按白名单净化', () => {
    const stored = toStoredMessages([{
      id: 1,
      role: 'assistant',
      authority: '已读取',
      fileImport: {
        id: 'imp-1',
        title: '导入宿舍管理',
        fileName: '宿舍名单.xlsx',
        collection: 'dorm',
        label: '宿舍管理',
        status: 'done',
        summary: '成功导入',
        stats: { totalRows: 3, added: 1, updated: 0, skipped: 2, students: 2 },
        questions: [{ key: 'x', label: '不应落盘' }],
        skippedRows: [{ line: 4, reason: '缺少宿舍号' }],
        warnings: [],
        changes: [{ label: '1号楼302', old: '', new: '成员：张伟、李娜' }],
        logId: 'log-1',
        rawTable: { secret: true }
      }
    }])
    const restored = loadMessages([{ messages: stored }]).messages[0].fileImport
    expect(restored.id).toBe('imp-1')
    expect(restored.status).toBe('done')
    expect(restored.stats.added).toBe(1)
    expect(restored.skippedRows[0].reason).toBe('缺少宿舍号')
    expect(restored.logId).toBe('log-1')
    expect(restored.questions).toEqual([])
    expect(restored.rawTable).toBeUndefined()
  })
})
