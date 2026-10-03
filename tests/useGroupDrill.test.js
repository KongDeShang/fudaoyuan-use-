import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import { useGroupDrill } from '../src/renderer/src/utils/useGroupDrill.js'

/**
 * `useGroupDrill` 收的是记过处分 / 学业预警 / 家长联系 / 谈心谈话四个栏目
 * 逐字重复的那段状态机。这种"把四份一样的代码换成一个"的改动，
 * 唯一会出事的地方是**某个页面的行为被顺手改了**，而界面上看不出来：
 *   · 分组排序换了 → 卡片顺序变
 *   · 学生行的「最近一次」取了不同的一条 → 显示的类型/等级变了
 *   · 抽屉里的时间线顺序反了 → 最新的那条跑到最下面
 * 所以这里不测"能不能分组"，只把四个页面之间**本来就不一样的那几处**
 * 逐条钉住，保证抽出来之后每一处还是原来的样子。
 */

const store = {
  classOf: (name) => ({ 张伟: '软件2201', 李娜: '软件2201', 王强: '软件2202' }[name] || ''),
  discipline: [
    { id: 'd1', studentName: '张伟', date: '2026-03-01', type: '警告' },
    { id: 'd2', studentName: '张伟', date: '2026-05-01', type: '记过' },
    { id: 'd3', studentName: '李娜', date: '2026-04-01', type: '警告' },
    { id: 'd4', studentName: '王强', date: '2026-01-01', type: '严重警告' }
  ]
}

const drill = (opts = {}) => useGroupDrill(store, { collection: 'discipline', ...opts })

describe('useGroupDrill —— 班级卡片', () => {
  it('按班级分组，默认按最近日期倒序（处分 / 预警就是这样）', () => {
    const { classGroups } = drill()
    expect(classGroups.value.map(g => [g.className, g.records.length, g.lastDate]))
      .toEqual([['软件2201', 3, '2026-05-01'], ['软件2202', 1, '2026-01-01']])
  })

  it('查不到班级的记录归到「未分班」，不会被丢掉', () => {
    const s = { ...store, classOf: () => '', discipline: [{ id: 'x', studentName: '无名', date: '2026-01-01' }] }
    const { classGroups } = useGroupDrill(s, { collection: 'discipline' })
    expect(classGroups.value.map(g => g.className)).toEqual(['未分班'])
  })

  it('students 是去重后的人名，空姓名不进（卡片上的「学生 N 人」）', () => {
    const s = {
      ...store,
      discipline: [
        { id: 'a', studentName: '张伟', date: '2026-01-01' },
        { id: 'b', studentName: '张伟', date: '2026-01-02' },
        // 没有姓名的记录：仍会进某张卡片的 records（条数照数），但不进 students
        { id: 'c', studentName: '', date: '2026-01-03' }
      ]
    }
    const { classGroups } = useGroupDrill(s, { collection: 'discipline' })
    const named = classGroups.value.find(g => g.className === '软件2201')
    expect(named.students).toEqual(['张伟'])
    expect(named.records).toHaveLength(2)
    const unnamed = classGroups.value.find(g => g.className === '未分班')
    expect(unnamed.students).toEqual([])
    expect(unnamed.records).toHaveLength(1)
  })

  it('groupSort 换掉默认排序（家长联系 / 谈心谈话按班级名升序）', () => {
    const { classGroups } = drill({ groupSort: (a, b) => a.className.localeCompare(b.className) })
    expect(classGroups.value.map(g => g.className)).toEqual(['软件2201', '软件2202'])
  })

  it('filterGroups 在这个栏目自己的筛选条件上生效', () => {
    const only = ref('软件2202')
    const { classGroups } = drill({ filterGroups: (g) => !only.value || g.className === only.value })
    expect(classGroups.value.map(g => g.className)).toEqual(['软件2202'])
    only.value = ''
    expect(classGroups.value).toHaveLength(2)
  })

  it('groupExtra 把额外统计并到分组上（预警卡片的黄 / 红条数）', () => {
    const { classGroups } = drill({ groupExtra: (records) => ({ red: records.filter(r => r.type === '记过').length }) })
    expect(classGroups.value[0]).toMatchObject({ className: '软件2201', red: 1 })
  })
})

describe('useGroupDrill —— 班级抽屉', () => {
  it('openClass 打开抽屉并记住班级，classStudents 列出该班学生', () => {
    const d = drill()
    expect(d.classDrawer.value).toBe(false)
    d.openClass('软件2201')
    expect(d.classDrawer.value).toBe(true)
    expect(d.classDrawerName.value).toBe('软件2201')
    expect(d.classStudents.value.map(s => s.studentName)).toEqual(['张伟', '李娜'])
  })

  it('学生行的 lastDate 取该生最近一次，count 是记录条数', () => {
    const d = drill()
    d.openClass('软件2201')
    expect(d.classStudents.value.find(s => s.studentName === '张伟'))
      .toMatchObject({ count: 2, lastDate: '2026-05-01' })
  })

  it('studentExtra 拿到的是**按日期倒序**的记录，第一条就是「最近一次」', () => {
    const d = drill({
      studentExtra: (desc) => ({ lastType: desc[0].type })
    })
    d.openClass('软件2201')
    // 张伟最近一次是 2026-05-01 的记过，不是 03-01 的警告
    expect(d.classStudents.value.find(s => s.studentName === '张伟').lastType).toBe('记过')
  })

  it('studentExtra 还能拿到学生姓名（搜索命中高亮要用）', () => {
    const d = drill({ studentExtra: (_desc, name) => ({ hit: name === '李娜' }) })
    d.openClass('软件2201')
    expect(d.classStudents.value.map(s => s.hit)).toEqual([false, true])
  })

  it('studentSort 换掉默认排序（家长联系 / 谈心谈话：命中优先，其次按条数）', () => {
    const d = drill({
      studentSort: (a, b) => (b.count - a.count)
    })
    d.openClass('软件2201')
    expect(d.classStudents.value[0].studentName).toBe('张伟')
  })

  it('classStudentsSource=collection：筛选变了但抽屉还开着，该班学生照常列出', () => {
    const only = ref('')
    const d = drill({ filterGroups: (g) => !only.value || g.className === only.value })
    d.openClass('软件2201')
    only.value = '软件2202' // 分组被筛掉了
    expect(d.classGroups.value.map(g => g.className)).toEqual(['软件2202'])
    expect(d.classStudents.value.map(s => s.studentName)).toEqual(['张伟', '李娜'])
  })

  it('classStudentsSource=group：同一时刻抽屉会变成空的（这是另外两个页面本来的行为）', () => {
    const only = ref('')
    const d = drill({
      filterGroups: (g) => !only.value || g.className === only.value,
      classStudentsSource: 'group'
    })
    d.openClass('软件2201')
    expect(d.classStudents.value).toHaveLength(2)
    only.value = '软件2202'
    expect(d.classStudents.value).toEqual([])
  })

  it('抽屉还没打开时学生列表是空的，不会先去算一份', () => {
    expect(drill().classStudents.value).toEqual([])
  })
})

describe('useGroupDrill —— 学生抽屉', () => {
  it('默认时间线按日期升序（处分 / 预警）', () => {
    const d = drill()
    d.openStudent('张伟')
    expect(d.studentDrawer.value).toBe(true)
    expect(d.studentRecords.value.map(r => r.date)).toEqual(['2026-03-01', '2026-05-01'])
  })

  it('recordsAscending=false 时按日期倒序（家长联系 / 谈心谈话）', () => {
    const d = drill({ recordsAscending: false })
    d.openStudent('张伟')
    expect(d.studentRecords.value.map(r => r.date)).toEqual(['2026-05-01', '2026-03-01'])
  })

  it('学生抽屉不受分组筛选影响：看的是这个人的全部记录', () => {
    const filter = ref('软件2202')
    const d = drill({ source: () => store.discipline.filter(r => store.classOf(r.studentName) === filter.value) })
    d.openStudent('张伟')
    // source 被页面自己的筛选掐掉了张伟，抽屉就是空的 —— 说明它确实走的是 source，
    // 而不是"绕过筛选偷偷去翻全表"（这是四个页面共同的行为，必须保持）
    expect(d.studentRecords.value).toEqual([])
  })
})
