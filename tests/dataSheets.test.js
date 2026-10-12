import { describe, it, expect, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  DATA_SHEETS, SYNONYMS, getSheet, sheetAliases, buildTemplate, buildExport
} from '../src/renderer/src/utils/dataSheets.js'
import { RECORD_EDITOR_FIELDS } from '../src/renderer/src/utils/recordEditorFields.js'
import { parseCsvTable, mapTable, matchIn } from '../src/renderer/src/utils/importer.js'
import { scopeOptions } from '../src/renderer/src/utils/importScope.js'

/**
 * 「一份声明」的守门。
 *
 * 批次 2 把导入从"只做过学生名单一次"变成"每张表一份声明、其余全推出来"，
 * 好处是模板/导出/列映射/认同一条记录只有一个源头；代价是**声明写错了没人拦**。
 * 下面这五条就是那个"没人拦"的补丁 —— 它们不测具体某张表的功能，测的是
 * "这张表自洽吗"：
 *
 *   1. 模板表头 ⊆ 导出表头 ⊆ 可识别的列（见 dataSheets.js 顶部不变量①）
 *   2. 每个主键字段都得在模板里露个面（否则导入时用户根本没法填"认人"的那一列）
 *   3. 每张表的 collection 真的在 store 上（写错一个字 = 导入到无底洞）
 *   4. 自己下发的模板，自己要能解析回来、且落到正确的字段上
 *   5. `fields` 必须是 RECORD_EDITOR_FIELDS 的那一份**引用**，不是抄的副本
 */

/**
 * 「身份证号【敏感】」→「身份证号」。
 * 方括号里那句是**给我们自己看的提示**（"这一列你别随手转发"），不是列名的一部分 ——
 * 模板有它、导出没有，比较时必须先抹掉，否则每次都会红在这上面。
 */
const bare = (label) => String(label).replace(/【[^】]*】/g, '').trim()

/** 表头文案 → 字段 的完整映射结果 */
const headerFields = (sheet) => {
  const aliases = sheetAliases(sheet)
  return [...(sheet.template || []), ...(sheet.templateSensitive || []),
    ...(sheet.export || []), ...(sheet.exportSensitive || [])]
    .map(f => ({ label: bare(f.label), key: f.key, field: matchIn(aliases, f.label) }))
}

const SHEETS = Object.values(DATA_SHEETS)

beforeEach(() => setActivePinia(createPinia()))

describe('声明的自洽：三份表头同源', () => {
  it('模板表头 ⊆ 导出表头（能导进来的，一定拿得回去）', () => {
    for (const sheet of SHEETS) {
      const exported = new Set([...(sheet.export || []), ...(sheet.exportSensitive || [])].map(f => bare(f.label)))
      for (const f of [...(sheet.template || []), ...(sheet.templateSensitive || [])]) {
        expect(exported.has(bare(f.label)), `${sheet.label}：模板里有「${bare(f.label)}」，导出里却没有`).toBe(true)
      }
    }
  })

  it('导出表头 ⊆ 可识别的列（导出的文件自己能导回来）', () => {
    for (const sheet of SHEETS) {
      for (const h of headerFields(sheet)) {
        expect(h.field, `${sheet.label}：表头「${h.label}」认不出字段`).toBeTruthy()
      }
    }
  })

  it('每个表头认到的是它自己那个字段（不是别的字段）', () => {
    for (const sheet of SHEETS) {
      for (const h of headerFields(sheet)) {
        expect(h.field, `${sheet.label}：「${h.label}」认成了 ${h.field}，应当是 ${h.key}`).toBe(h.key)
      }
    }
  })

  it('每个主键字段都在模板里（认人那一列总得让用户填得进去）', () => {
    for (const sheet of SHEETS) {
      const keys = new Set((sheet.template || []).map(f => f.key))
      for (const k of sheet.key || []) {
        expect(keys.has(k), `${sheet.label}：主键字段 ${k} 不在模板列里`).toBe(true)
      }
      for (const k of sheet.keyAlt || []) {
        expect(keys.has(k), `${sheet.label}：备用键字段 ${k} 不在模板列里`).toBe(true)
      }
    }
  })

  it('每张表的集合真的在 store 上（拼错一个字就是导进无底洞）', async () => {
    const { useAppStore } = await import('../src/renderer/src/stores/appStore.js')
    const store = useAppStore()
    for (const sheet of SHEETS) {
      expect(Array.isArray(store[sheet.collection]), `store 上没有 ${sheet.collection} 这个集合`).toBe(true)
      expect(getSheet(sheet.collection)).toBe(sheet)
    }
    expect(getSheet('不存在的集合')).toBe(null)
  })

  it('fields 是 RECORD_EDITOR_FIELDS 的引用，不是副本', () => {
    // 抄一份的后果：抽屉里能填、导进来却落到了别的键上
    expect(DATA_SHEETS.scores.fields).toBe(RECORD_EDITOR_FIELDS.scores.fields)
    // 学生的 fields 是 null：它不是"挂在学生上的记录"，没有编辑抽屉那一套
    expect(DATA_SHEETS.students.fields).toBe(null)
  })
})

describe('模板 → 解析 → 字段 的往返', () => {
  // 课表的模板是**整块网格**（7 列 × 第 1~10 节），不走"一行示例"那条路：
  // 网格里没有示例课程，也不该有（见 tests/scheduleGrid.test.js 第 ② 条）。
  it('网格模板的往返另走一条：认得出形状、且空模板导不出任何一行', async () => {
    const { asScheduleGrid, parseScheduleGrid } = await import('../src/renderer/src/utils/scheduleGrid.js')
    for (const sheet of SHEETS) {
      if (typeof sheet.gridTemplate !== 'function') continue
      const table = parseCsvTable(buildTemplate(sheet))
      const grid = asScheduleGrid(table)
      expect(grid, `${sheet.label} 的模板没被认成网格`).toBeTruthy()
      expect(grid.headers[0]).toBe('节次')
      const { rows, errors } = parseScheduleGrid(grid, { className: '计算机1班', term: '2025-2026学年第一学期' })
      expect(rows, `${sheet.label} 的空模板不该导出任何一行`).toEqual([])
      expect(errors, `${sheet.label} 的空模板不该报错`).toEqual([])
    }
  })

  it('自己下发的模板，自己解析得回来', () => {
    for (const sheet of SHEETS) {
      if (typeof sheet.gridTemplate === 'function') continue
      for (const sensitive of [false, true]) {
        const table = parseCsvTable(buildTemplate(sheet, sensitive))
        expect(table.headers.length, `${sheet.label} 的模板没有表头`).toBeGreaterThan(0)

        const { rows, unmatched } = mapTable(sheetAliases(sheet), table)
        expect(unmatched, `${sheet.label} 的模板里有认不出的列：${unmatched.join('、')}`).toEqual([])
        expect(rows, `${sheet.label} 的模板应当有且只有一行示例`).toHaveLength(1)

        // 每一列的值都落到它该在的字段上（示例行就是各列自己的 example）
        for (const f of [...(sheet.template || []), ...(sensitive ? sheet.templateSensitive || [] : [])]) {
          if (f.example == null) continue
          expect(rows[0][f.key], `${sheet.label} 的「${f.label}」没落到 ${f.key} 上`).toBe(f.example)
        }
      }
    }
  })

  it('导出的表头按声明来，导出 → 解析 拿得到同一批键', () => {
    const sheet = DATA_SHEETS.scores
    const csv = buildExport(sheet, [{
      studentName: '张三', studentNo: '2024001', examName: '期末考试', subject: '高等数学（一）',
      score: 86, fullScore: 100, credit: 4, date: '2025-01-10', notes: '含,逗号'
    }])
    const { rows, unmatched } = mapTable(sheetAliases(sheet), parseCsvTable(csv))
    expect(unmatched).toEqual([])
    expect(rows[0]).toMatchObject({
      studentName: '张三', examName: '期末考试', subject: '高等数学（一）',
      score: '86', fullScore: '100', credit: '4', notes: '含,逗号'
    })
  })
})

describe('范围（scope）声明', () => {
  it('课表的范围是班级 + 学期，两个都必填（它的文件里没有这两列）', () => {
    const s = DATA_SHEETS.timetable
    expect(s.scope.map(f => f.key)).toEqual(['className', 'term'])
    for (const f of s.scope) {
      expect(f.required, `${f.key} 得是必填 —— 不选就不知道这次要动哪一块`).toBe(true)
      expect(typeof f.options).toBe('function')
      expect(typeof f.label).toBe('string')
    }
  })

  it('学期**不在**课表的主键里（老记录没有 term 字段，放进去会认成两条）', () => {
    expect(DATA_SHEETS.timetable.key).not.toContain('term')
    expect(DATA_SHEETS.timetable.keyAll).toBe(true)
  })

  it('两个栏都能取到选项：班级来自 store、学期来自 utils/term（不就地写一张死表）', async () => {
    const { useAppStore } = await import('../src/renderer/src/stores/appStore.js')
    const store = useAppStore()
    const opts = scopeOptions(DATA_SHEETS.timetable.scope, store)
    expect(opts.className).toEqual(store.classList)
    expect(opts.term.length).toBeGreaterThan(3)
  })
})

describe('学生声明沿用全站那份同义词表', () => {
  it('students 的 aliases 就是 importer 一直在用的 SYNONYMS（没有另抄一份）', () => {
    expect(DATA_SHEETS.students.aliases).toBe(SYNONYMS)
  })

  it('「备注」这一列认得出来 —— 导出一定会写它，导入不能丢', () => {
    expect(matchIn(SYNONYMS, '备注')).toBe('notes')
  })
})

// ── 阶段2 · 导入字段完善：毕业学校可识别 + 英文字段中文化 ──────────────
// 用户反馈：名单里「毕业学校」列认不出来被丢掉；下拉里出现一堆英文 key。
// 三条断言钉住：① 毕业学校及其常见叫法能认到 graduateSchool；② 下拉选项
// 不再出现裸英文 key（无中文名的键都有中文标签）；③ normalizeStudent 保留该字段。
describe('导入字段完善（阶段2）', () => {
  const students = DATA_SHEETS.students
  const aliases = sheetAliases(students)

  it('「毕业学校」及其常见叫法能认到 graduateSchool', () => {
    for (const h of ['毕业学校', '毕业院校', '原毕业学校', '生源高中', '高中学校', '高中', '母校']) {
      expect(matchIn(aliases, h)).toBe('graduateSchool')
    }
  })

  it('字段下拉不再出现裸英文 key（都有中文标签）', async () => {
    const { sheetFieldOptions } = await import('../src/renderer/src/utils/dataSheets.js')
    const options = sheetFieldOptions(students)
    const englishKeys = ['qq', 'nation', 'birthday', 'grade', 'level', 'eduYears',
      'enrollDate', 'graduationDate', 'graduateSchool', 'counselorName',
      'dormBuilding', 'politicalStatus', 'joinDate', 'academicScore', 'credits', 'classRank']
    for (const k of englishKeys) {
      const opt = options.find(o => o.key === k)
      expect(opt, '字段 ' + k + ' 应存在').toBeTruthy()
      expect(opt.label, '字段 ' + k + ' 的 label 不应还是英文 key').not.toBe(k)
    }
  })

  it('normalizeStudent 保留 graduateSchool', async () => {
    const { normalizeStudent } = await import('../src/renderer/src/utils/normalize/student.js')
    const s = normalizeStudent({ name: '张三', studentNo: '2024001', graduateSchool: '石家庄市第一中学' })
    expect(s.graduateSchool).toBe('石家庄市第一中学')
    // 未知键不再落进 customFields（白名单已含它）
    expect(s.customFields.graduateSchool).toBeUndefined()
  })
})
