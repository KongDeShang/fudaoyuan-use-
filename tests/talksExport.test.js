import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  TALK_EXPORT_HEADERS, talkExportRow, buildTalkExport, talkExportSummary
} from '../src/renderer/src/utils/talksExport.js'

/**
 * 谈心谈话导出（审查 D6）。
 *
 * 缺陷的形状很安静：页面筛到"某个班 / 某段时间"，点导出，文件里却是**全库**。
 * 表头对、编码对、格式对，没有一个字提示"这批不是你屏幕上那批" ——
 * 用户拿它去做汇报，从第一行起口径就是错的，而且要过很久才会有人发现。
 *
 * 所以这里钉两件事：
 *   ① 装配用的是**传进来的那一批**（范围由页面给，本条链路上没有"全库"这个概念）；
 *   ② 少导了就说少导了（提示里带上全库条数），不靠用户自己去数。
 */

const store = {
  studentByName: (n) => ({ '王芳': { class: '计算机1班' }, '李四': { class: '计算机2班' } })[n] || null
}

const talk = (over = {}) => ({
  id: 't1', date: '2026-10-05', studentName: '王芳', way: '面谈', topic: '学业',
  content: '聊了聊', assessment: '状态一般', measures: '每周回访',
  followUp: true, followUpDate: '2026-10-12', followUpDone: false,
  ...over
})

describe('行装配', () => {
  it('表头有几列，行就得有几列（错列是 CSV 最难看出来的坏法）', () => {
    const row = talkExportRow(store, talk())
    expect(row).toHaveLength(TALK_EXPORT_HEADERS.length)
  })

  it('班级取学生档案；档案里没有这位学生时留空，不写 undefined', () => {
    expect(talkExportRow(store, talk())[2]).toBe('计算机1班')
    expect(talkExportRow(store, talk({ studentName: '没这个人' }))[2]).toBe('')
  })

  it('回访三列写成"是/否 + 日期 + 已完成/未完成"', () => {
    const row = talkExportRow(store, talk())
    expect(row.slice(8)).toEqual(['是', '2026-10-12', '未完成'])
    const done = talkExportRow(store, talk({ followUpDone: true, followUpDate: '' }))
    expect(done.slice(8)).toEqual(['是', '', '已完成'])
    const none = talkExportRow(store, talk({ followUp: false }))
    expect(none[8]).toBe('否')
  })

  it('缺字段的行不炸，也不会把 undefined 写进文件', () => {
    const row = talkExportRow(store, { studentName: '王芳' })
    expect(row.every(c => typeof c === 'string')).toBe(true)
    expect(row.join(',')).not.toContain('undefined')
  })
})

describe('导的是哪一批', () => {
  const list = [talk(), talk({ id: 't2', studentName: '李四' })]

  it('传进来两条就导两条 —— 全库在这个函数里没有位置', () => {
    const { headers, rows } = buildTalkExport(store, list)
    expect(rows).toHaveLength(2)
    expect(rows.map(r => r[1])).toEqual(['王芳', '李四'])
    expect(headers).toEqual(TALK_EXPORT_HEADERS)
  })

  it('筛选后一条不剩时导出一份只有表头的文件，而不是"干脆导出全部"', () => {
    expect(buildTalkExport(store, []).rows).toEqual([])
    // 形状不对（null / undefined）按空处理，不抛
    expect(buildTalkExport(store, null).rows).toEqual([])
    expect(buildTalkExport(store, undefined).rows).toEqual([])
  })

  it('提示：全部导出说条数，筛选导出把"被筛掉了多少"说出来', () => {
    expect(talkExportSummary(3, 3)).toBe('共 3 条')
    expect(talkExportSummary(2, 200)).toBe('当前筛选后 2 条（全部 200 条）')
    // 全库本来就是空的：两句话都不该说成"筛掉了 0 条"
    expect(talkExportSummary(0, 0)).toBe('共 0 条')
  })
})

describe('页面接线（源码级）', () => {
  const src = readFileSync(
    new URL('../src/renderer/src/views/Talks.vue', import.meta.url),
    'utf8'
  )
  const fn = src.slice(src.indexOf('function onExportTalks'), src.indexOf('function openAdd'))

  it('导出的数据源是筛选结果，不是全库', () => {
    expect(fn).toContain('filteredTalks.value')
    // 旧写法：store.talks.map(...) 直接当数据源 —— 那正是"筛了却导全部"的来处。
    // 现在 store.talks 只出现一次，且是用来算"全部 N 条"的。
    expect(fn).not.toMatch(/store\.talks\.map/)
    expect(fn.match(/store\.talks/g) || []).toHaveLength(1)
    expect(fn).toContain('buildTalkExport(store, list)')
  })

  it('提示里带上全库条数（否则用户只能自己数文件）', () => {
    // 全库条数只取一次：确认框与成功提示引用同一个 allCount，不会两处各算一遍。
    expect(fn).toContain('const allCount = store.talks.length')
    expect(fn).toContain('talkExportSummary(list.length, allCount)')
  })

  it('按钮就写它将要做什么：有筛选时说"导出筛选结果"', () => {
    expect(src).toMatch(/label: hasFilter\.value \? '导出筛选结果' : '导出记录'/)
    // 空态与导出按钮共用同一个"有没有筛选"的判据（两处各判一次必然分家）
    expect(src).toContain('const hasFilter = computed(() => scopeFilters.value.some(f => f.value))')
  })
})
