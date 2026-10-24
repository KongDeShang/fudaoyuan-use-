import { describe, it, expect, vi } from 'vitest'

// 最后一组要驱动 useCrud，它 import 了 element-plus；node 环境里没有 DOM。
vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  ElMessageBox: { confirm: vi.fn().mockResolvedValue('confirm') }
}))

import {
  LOG_ACTIONS, LOG_RETENTION_DEFAULT, MAX_LOGS, DIFF_VALUE_MAX,
  moduleLabelOf, fieldLabelOf, diffObjects, describeTarget, buildLogEntry,
  logChangeTo, pruneLogs
} from '../src/renderer/src/utils/operationLog.js'

/**
 * 操作日志（批次四 · 4A）。
 *
 * 这一批真正的修复是「日志页写着'操作会自动记录'、而代码里一条都没记」——
 * 所以下面的用例不只验函数本身，还要把**"手动增删改会真的产生日志"**钉住
 * （见最后一组，直接驱动 useCrud）。
 */

describe('模块名归一：认不出来就原样吐回去，不编一个"其它"', () => {
  it('DOMAINS 里有的集合取它的中文名', () => {
    expect(moduleLabelOf('scores')).toBe('成绩管理')
    expect(moduleLabelOf('psych')).toBe('心理摸排')
    expect(moduleLabelOf('talks')).toBe('谈心谈话')
  })

  it('DOMAINS 没覆盖的几个由补充表补上', () => {
    expect(moduleLabelOf('comp_works')).toBe('科创成果')
    expect(moduleLabelOf('node')).toBe('日程表')
    expect(moduleLabelOf('settings')).toBe('设置')
  })

  it('不认识的集合名原样返回 —— "其它"会让两条不同的日志看起来像同一个模块', () => {
    expect(moduleLabelOf('whatever')).toBe('whatever')
    expect(moduleLabelOf('')).toBe('')
    expect(moduleLabelOf(undefined)).toBe('')
  })
})

describe('字段中文名：先问档案抽屉那份配置，再问通用表，最后原样吐 key', () => {
  it('档案抽屉里配过的字段用它的 label', () => {
    // talks 的编辑器里 topic 叫「主题」
    expect(fieldLabelOf('talks', 'topic')).toBe('主题')
  })

  it('通用字段（各模块都叫这个名字的）用通用表', () => {
    expect(fieldLabelOf('whatever', 'studentName')).toBe('学生姓名')
    expect(fieldLabelOf('whatever', 'name')).toBe('姓名')
  })

  it('认不出来就显示原始 key —— 编一个中文名没人看得出来是编的', () => {
    expect(fieldLabelOf('talks', 'internalFlag')).toBe('internalFlag')
  })
})

describe('diffObjects：字段级差异', () => {
  it('只列出真的变了的字段', () => {
    const before = { studentName: '张伟', level: 'L2', notes: '旧' }
    const after = { studentName: '张伟', level: 'L1', notes: '旧' }
    const d = diffObjects(before, after, { collection: 'focus' })
    expect(d).toHaveLength(1)
    expect(d[0]).toMatchObject({ field: 'level', old: 'L2', new: 'L1' })
  })

  it('id / createdAt / updatedAt / revision 不算改动（内部元数据不是业务编辑）', () => {
    const d = diffObjects(
      { id: 'a', createdAt: '2026-01-01', updatedAt: '2026-01-01', revision: 1, level: 'L1' },
      { id: 'a', createdAt: '2026-01-01', updatedAt: '2026-09-09', revision: 2, level: 'L1' }
    )
    expect(d).toEqual([])
  })

  it('"没填"的三种写法视为同一件事：空串 / undefined / null', () => {
    // 表单交上来是 ''，老记录里该键可能根本不存在。不归一的话，
    // "打开一条、什么都不改、点保存"会给每个空字段记一条假改动。
    expect(diffObjects({ notes: '' }, { notes: undefined })).toEqual([])
    expect(diffObjects({ notes: null }, { notes: '' })).toEqual([])
    expect(diffObjects({}, { notes: '' })).toEqual([])
  })

  it('数组与对象按内容比，不是按引用比', () => {
    expect(diffObjects({ tags: ['a'] }, { tags: ['a'] })).toEqual([])
    expect(diffObjects({ tags: ['a'] }, { tags: ['a', 'b'] })).toHaveLength(1)
  })

  it('新增的字段也算一条改动（老记录里没有这个键）', () => {
    const d = diffObjects({ a: 1 }, { a: 1, b: '新' })
    expect(d).toHaveLength(1)
    expect(d[0]).toMatchObject({ field: 'b', old: '', new: '新' })
  })

  it('超长值截断，并且**明说**截断到多少字（不是悄悄少半截）', () => {
    const long = '字'.repeat(DIFF_VALUE_MAX + 50)
    const d = diffObjects({ content: '' }, { content: long })
    expect(String(d[0].new).length).toBeLessThan(long.length)
    expect(String(d[0].new)).toContain('已截断')
    expect(String(d[0].new)).toContain(String(long.length))
  })
})

describe('describeTarget：能在列表里认出是哪条', () => {
  it('优先学生姓名（辅导员是按人找事的），并标明这是人名', () => {
    expect(describeTarget({ studentName: '张伟', id: 'x1' })).toEqual({ text: '张伟', person: true })
  })

  it('没有姓名时退到标题 / 主题 / 课程，且**不算人名**', () => {
    // 这条布尔值是导出诊断包时"该不该按人名打码"的唯一依据：
    // 高数课被按人名打成「高*学」和学生的真名被原样写出去，都很难看。
    expect(describeTarget({ topic: '学风谈心', id: 'x1' })).toEqual({ text: '学风谈心', person: false })
    expect(describeTarget({ course: '高等数学', id: 'x1' })).toEqual({ text: '高等数学', person: false })
  })

  it('什么都没有时用 id 兜底，而不是空字符串', () => {
    expect(describeTarget({ id: 'talk_1' }).text).toBe('talk_1')
    expect(describeTarget(null)).toEqual({ text: '', person: false })
  })
})

describe('buildLogEntry：一条日志的形状', () => {
  it('带上模块、动作、目标、来源，并且 before/after 只留变化过的字段', () => {
    const before = { studentName: '张伟', level: 'L2', notes: '没改' }
    const after = { studentName: '张伟', level: 'L1', notes: '没改' }
    const e = buildLogEntry({ collection: 'focus', action: '编辑', before, after })
    expect(e.module).toBe('重点学生')
    expect(e.action).toBe('编辑')
    expect(e.target).toBe('张伟')
    expect(e.source).toBe('manual')
    expect(e.diff.map(d => d.field)).toEqual(['level'])
    // 取舍：不留全量快照，只留变化过的字段 —— 否则等于把每条记录再存一份，
    // 身份证号这类敏感字段会被多复制一份。
    expect(Object.keys(e.before)).toEqual(['level'])
    expect(Object.keys(e.after)).toEqual(['level'])
    // target 取自 studentName，所以标成"这是人名"（导出时要按人名打码）
    expect(e.person).toBe(true)
  })

  it('目标不是人名时不打 person 标记 —— 否则「高等数学」会被打成「高*学」', () => {
    const e = buildLogEntry({ collection: 'attendance', action: '编辑', before: { course: '高等数学' }, after: { course: '线性代数' } })
    // 取改后那份：日志说的是"现在的这条叫什么"，改名的记录不该还挂在旧名字上
    expect(e.target).toBe('线性代数')
    expect(e).not.toHaveProperty('person')
  })

  it('新增（没有 before）时不产生 diff，但 target 仍要有', () => {
    const e = buildLogEntry({ collection: 'talks', action: '添加', after: { studentName: '李娜', topic: '谈心' } })
    expect(e.diff).toBeUndefined()
    expect(e.target).toBe('李娜')
    expect(e.detail).toBe('谈心谈话 · 李娜')
  })

  it('count 只在是真数字时写进去', () => {
    expect(buildLogEntry({ collection: 'talks', action: '添加', after: {}, count: 12 }).count).toBe(12)
    expect(buildLogEntry({ collection: 'talks', action: '添加', after: {} })).not.toHaveProperty('count')
  })

  it('extra 能塞进 AI 写入专用的 origin / undo', () => {
    const e = buildLogEntry({
      collection: 'students', action: 'AI写入', after: {}, extra: { origin: 'ai-write', undo: { id: 1 } }
    })
    expect(e.origin).toBe('ai-write')
    expect(e.undo).toEqual({ id: 1 })
  })
})

describe('logChangeTo：三条必须处处一致的规矩', () => {
  const makeStore = () => ({ logs: [], addLog: vi.fn() })

  it('编辑但一个字段都没改 → 不记（"看一眼再保存"不该刷一条空日志）', () => {
    const store = makeStore()
    const ok = logChangeTo(store, { collection: 'focus', action: '编辑', before: { level: 'L1' }, after: { level: 'L1' } })
    expect(ok).toBe(false)
    expect(store.addLog).not.toHaveBeenCalled()
  })

  it('store 上没有 addLog（单测里的假 store）→ 安静跳过，不抛', () => {
    expect(() => logChangeTo({}, { collection: 'focus', action: '添加', after: { id: 1 } })).not.toThrow()
    expect(logChangeTo({}, { collection: 'focus', action: '添加', after: { id: 1 } })).toBe(false)
    expect(logChangeTo(null, { collection: 'focus', action: '添加' })).toBe(false)
  })

  it('调用方给的 detail 真的会落到日志上（曾漏转发，静默退回」模块名」）', () => {
    const store = makeStore()
    logChangeTo(store, {
      collection: 'scores', action: '导入', count: 300,
      detail: '成绩导入（成绩.csv）：新增 300 条'
    })
    const entry = store.addLog.mock.calls[0][0]
    expect(entry.detail).toBe('成绩导入（成绩.csv）：新增 300 条')
    expect(entry.count).toBe(300)
    // 没传 detail 时仍旧兜底成「模块 · 目标」，不是空字符串
    const store2 = makeStore()
    logChangeTo(store2, { collection: 'scores', action: '导入', after: { studentName: '张伟' } })
    expect(store2.addLog.mock.calls[0][0].detail).toBe('成绩管理 · 张伟')
  })

  it('detail 走 extra 的老写法继续有效（六个调用点都是这么写的）', () => {
    const store = makeStore()
    logChangeTo(store, {
      collection: 'comp', action: '替换附件', after: { title: 'X' },
      extra: { detail: '通知文件：旧.pdf → 新.pdf' }
    })
    expect(store.addLog.mock.calls[0][0].detail).toBe('通知文件：旧.pdf → 新.pdf')
  })

  it('写日志抛错 → 只报控制台，不让"已经存上的保存"看起来像失败', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = { addLog: () => { throw new Error('磁盘满了') } }
    expect(() => logChangeTo(store, { collection: 'focus', action: '添加', after: { id: 1 } })).not.toThrow()
    expect(logChangeTo(store, { collection: 'focus', action: '添加', after: { id: 1 } })).toBe(false)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})

describe('pruneLogs：保留天数', () => {
  const now = new Date(2026, 9, 5, 12, 0, 0) // 本地时间 2026-10-05 12:00
  const at = (daysAgo, hour = 10) => {
    const d = new Date(2026, 9, 5 - daysAgo, hour, 0, 0)
    return { timestamp: d.toISOString() }
  }

  it('默认保留 180 天', () => {
    expect(LOG_RETENTION_DEFAULT).toBe(180)
    expect(pruneLogs([at(179), at(181)], { now })).toHaveLength(1)
  })

  it('按**本地日历天**数，不是按 180×24 小时 —— 否则东八区会把当天早上的日志提前算过期', () => {
    // 第 180 天那一天 08:00 的日志，本地日期仍在窗口内
    expect(pruneLogs([at(180, 8)], { now })).toHaveLength(1)
  })

  it('时间戳认不出来的条目保留 —— 宁可留一条没法归期的，也不因为一次格式问题整批删', () => {
    expect(pruneLogs([{ timestamp: '不是时间' }, at(9999)], { now })).toHaveLength(1)
  })

  it('条数上限照样生效，且保留的是最新的那批', () => {
    const many = Array.from({ length: MAX_LOGS + 10 }, (_, i) => ({ id: i, timestamp: now.toISOString() }))
    const out = pruneLogs(many, { now })
    expect(out).toHaveLength(MAX_LOGS)
    expect(out[0].id).toBe(0) // 输入是"新的在前"，裁的是尾巴
  })

  it('retentionDays 不是正数时不按时间裁（只受条数上限约束）', () => {
    expect(pruneLogs([at(9999)], { now, retentionDays: 0 })).toHaveLength(1)
    expect(pruneLogs([at(9999)], { now, retentionDays: 'abc' })).toHaveLength(1)
  })

  it('不改动传入的数组', () => {
    const input = [at(9999)]
    pruneLogs(input, { now })
    expect(input).toHaveLength(1)
  })
})

describe('动作词表', () => {
  it('是筛选项而不是白名单：常见动作都在里面', () => {
    for (const a of ['添加', '编辑', '删除', '导入', '导出']) expect(LOG_ACTIONS).toContain(a)
  })
})

describe('真正的问题：手动增删改要真的产生日志', () => {
  /**
   * 这一组是这次修复的"证词"。以前 useCrud 从来不调 addLog，
   * 于是在界面上改一百条记录，日志页一条都不显示 —— 而页面底部写着
   * 「操作会自动记录」。下面直接驱动 useCrud，验这句话兑现了。
   */
  it('useCrud 新增 / 编辑 / 删除都会写一条日志', async () => {
    vi.resetModules()
    const { useCrud } = await import('../src/renderer/src/utils/useCrud.js')
    const store = { focus: [], logs: [], addLog: vi.fn(), markDirty: vi.fn() }
    const crud = useCrud(store, {
      collection: 'focus', idPrefix: 'focus', defaults: { studentName: '', level: 'L2', category: '心理' }
    })

    crud.onSubmit({ studentName: '张伟', level: 'L2', category: '心理' })
    expect(store.addLog).toHaveBeenCalledTimes(1)
    expect(store.addLog.mock.calls[0][0]).toMatchObject({ module: '重点学生', action: '添加', target: '张伟' })

    crud.openEdit(store.focus[0])
    crud.onSubmit({ studentName: '张伟', level: 'L1', category: '心理' })
    const editEntry = store.addLog.mock.calls[1][0]
    expect(editEntry.action).toBe('编辑')
    expect(editEntry.diff.map(d => d.field)).toEqual(['level'])

    // 再存一次、什么都不改 → 不该多出一条
    crud.openEdit(store.focus[0])
    crud.onSubmit({ studentName: '张伟', level: 'L1', category: '心理' })
    expect(store.addLog).toHaveBeenCalledTimes(2)

    await crud.confirmDelete(store.focus[0])
    expect(store.addLog).toHaveBeenCalledTimes(3)
    expect(store.addLog.mock.calls[2][0].action).toBe('删除')
  }, 20000)
})
