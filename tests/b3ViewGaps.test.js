import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 批次 3 的三个「硬缺口」—— 都在**模板/接线**层面，node 环境没有 DOM，
 * 所以照 tests/d6Views.test.js 的做法按源码核：该有的入口在不在、
 * 旧写法有没有回来。每一条都对着界面上一种**具体样子**，
 * 不是对着变量名。
 *
 *   ① 成绩页：录错一条成绩没有任何入口能改或删（时间线抽屉只展示）
 *   ② 考勤页：记录列表不能截断，交给 RecordTable 分页渲染
 *   ③ 课表页：「所属班级」不在表单里，onSubmit 硬写成页头选中的那个班
 */

const read = (p) => readFileSync(new URL(`../src/renderer/src/${p}`, import.meta.url), 'utf8')

/**
 * 去掉注释后的源码。
 *
 * 「旧写法有没有回来」这类**否定**断言必须按它来核：注释里恰恰会写着
 * `.slice(0, 200)`、`className: selectedClass.value` 这些"以前是这样"的说明，
 * 直接搜原文会把讲解当成违规（本文件第一次跑就是这么红的）。
 */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')   // 块注释
    .replace(/^\s*\/\/.*$/gm, '')       // 整行行注释
    .replace(/\s\/\/[^'"\n]*$/gm, '')   // 跟在代码后面的行注释
}

const scores = read('views/Scores.vue')
const attendance = read('views/Attendance.vue')
const recordTable = read('components/table/RecordTable.vue')
const timetable = read('views/Timetable.vue')

describe('① Scores · 一条成绩要能改、能删', () => {
  it('学业成绩时间线每一条都能编辑、能删除', () => {
    const start = scores.indexOf('<!-- 科目历次成绩时间线 -->')
    expect(start).toBeGreaterThan(-1)
    const drawer = scores.slice(start, scores.indexOf('</el-drawer>', start))
    expect(drawer).toContain('scoreDetailRowsForSubject')
    expect(drawer).toMatch(/v-for="r in scoreDetailRowsForSubject\(scoreDetailSubject\)"/)
    expect(drawer).toMatch(/@click="openEditScore\(r\)"/)
    expect(drawer).toMatch(/@click="confirmDeleteScore\(r\)"/)
  })

  it('综测明细表每一行也能编辑、能删除', () => {
    const start = scores.indexOf('综测成绩明细抽屉')
    expect(start).toBeGreaterThan(-1)
    const drawer = scores.slice(start, scores.indexOf('</el-drawer>', start))
    expect(drawer).toContain('zongceDetailRows')
    expect(drawer).toMatch(/@click="openEditZongce\(row\)"/)
    expect(drawer).toMatch(/@click="confirmDeleteZongce\(row\)"/)
  })

  it('两个入口都是 useCrud 给的（确认文案点名对象 + 日志里可撤销），不是另写一套', () => {
    // 解构里必须**同时**拿到 openEdit 与 confirmDelete —— 只加按钮不解构，
    // 点下去是 undefined 调用的 TypeError，页面上看不出区别。
    expect(scores).toMatch(/openEdit: openEditScore, confirmDelete: confirmDeleteScore/)
    expect(scores).toMatch(/openEdit: openEditZongce, confirmDelete: confirmDeleteZongce/)
    // 两个集合各一份 useCrud，配置没串
    const scoresCrud = scores.slice(
      scores.indexOf('openEdit: openEditScore'),
      scores.indexOf('openEdit: openEditZongce')
    )
    expect(scoresCrud).toContain("collection: 'scores'")
    expect(scoresCrud).toContain("subject: '成绩'")
    const zongceCrud = scores.slice(scores.indexOf('openEdit: openEditZongce'))
    expect(zongceCrud).toContain("collection: 'zongce'")
    expect(zongceCrud).toContain("subject: '综测成绩'")
  })

  it('时间线拿到的是库里那条原始记录（否则 openEdit/confirmDelete 按 id 找不到）', () => {
    // buildCourseGroups 只分组、不克隆；这里核的是它确实以 store 的记录为输入
    expect(scores).toMatch(/buildCourseGroups\(scoreRecsOf\(/)
  })
})

describe('② Attendance · 记录不再被悄悄砍到 200 条', () => {
  it('截断写法彻底没了', () => {
    const code = stripComments(attendance)
    expect(code).not.toMatch(/slice\(0,\s*200\)/)
    // 更一般地：列表的取数里不许再出现"砍到某个固定条数"
    const listBody = code.slice(code.indexOf('const filteredRecords = computed'), code.indexOf('return list.sort'))
    expect(listBody).not.toMatch(/\.slice\(0,\s*\d{2,}\)/)
  })

  it('交给 RecordTable 分页渲染，数据一条不少', () => {
    const code = stripComments(attendance)
    const table = code.slice(code.indexOf('<RecordTable'), code.indexOf('</RecordTable>'))
    expect(table).toContain(':records="filteredRecords"')
    expect(table).toContain(':page-size="200"')
    expect(table).toContain('v-model:selected="selectedIds"')
    expect(code).not.toMatch(/v-for="r in renderedRecords"/)
    expect(code).not.toContain('new IntersectionObserver')
    expect(code).not.toContain("ref=\"loadMoreEl\"")
  })

  it('表格分页自己展示总数和页码，不用列表结尾文案兜底', () => {
    expect(recordTable).toMatch(/layout="total, prev, pager, next"/)
    expect(recordTable).toMatch(/:total="sortedRecords\.length"/)
    expect(recordTable).toMatch(/const pageRecords = computed/)
  })

  it('换筛选由 RecordTable 回到第一页，并清掉旧勾选', () => {
    expect(attendance).toContain(':records="filteredRecords"')
    expect(recordTable).toMatch(/watch\(\(\) => props\.records, \(\) => \{\s*page\.value = 1/)
    expect(recordTable).toMatch(/clearSelection\(\)/)
  })
})

describe('③ Timetable · 课程能落在别的班', () => {
  it('「所属班级」进了表单，而且是必填下拉', () => {
    expect(timetable).toMatch(/\{ key: 'className', label: '所属班级', type: 'select'/)
    // 选项从班级清单来（本轮已按自然序排好），不是空的
    expect(timetable).toMatch(/options: \(\) => classList\.value/)
  })

  it('保存时以表单里那个班为准，不再硬写成页头选中的班', () => {
    const code = stripComments(timetable)
    const start = code.indexOf('async function onSubmit(data)')
    expect(start).toBeGreaterThan(-1)
    const body = code.slice(start, code.indexOf("store.markDirty('timetable')", start))
    // 落库的班级取自表单；缺省才回落到页头选中的班（主干道行为不变）
    expect(body).toMatch(/const target = String\(data\.className \|\| selectedClass\.value \|\| ''\)\.trim\(\)/)
    expect(body).toMatch(/const payload = \{ \.\.\.data, className: target,/)
    // 真正的病根：编辑分支以前把 className 又改回页头那个班
    expect(body).not.toMatch(/className:\s*selectedClass\.value/)
  })

  it('落到别的班时说清落在哪儿（否则录完这一格还是空的，像没保存上）', () => {
    expect(timetable).toContain('（已保存到「${target}」的课表）')
  })

  it('「点空格子新增」仍预填页头选中的班 —— 主干道行为没变', () => {
    expect(timetable).toMatch(/className: selectedClass\.value, dayOfWeek: day, period/)
  })
})
