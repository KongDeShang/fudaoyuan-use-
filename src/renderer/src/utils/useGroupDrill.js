/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { ref, computed } from 'vue'
import { UNKNOWN_CLASS, classNameOf } from './classList'

/**
 * 「班级卡片 → 班级抽屉（学生列表）→ 学生抽屉（时间线）」这套钻取。
 *
 * 记过处分 / 学业预警 / 家长联系 / 谈心谈话四个栏目的这一段**骨架逐字相同**：
 * 按班级分组的卡片网格、点开某班看到该班学生名单、再点开某个学生看到他的时间线。
 * 每个栏目各抄一份，连 ref 名字都一样（classDrawer / classDrawerName /
 * classStudents / openClass / studentDrawer / studentDrawerName / openStudent）。
 * 这里把**状态机**和**派生数据**收成一份，模板留在各自的页面里不动 ——
 * 所以界面不发生变化，只是一处状态被复制成了四份的问题没有了。
 *
 * 只抽骨架，不抽文案、样式和表格内容：那些是每个栏目真正的差异，
 * 硬合并就得传一堆开关，反而比现在难读。
 *
 * @param {Record<string, any>} store  Pinia store
 * @param {object} options
 * @param {string} [options.collection] 集合名，如 'discipline'（取 store[collection] 作数据源）。
 *   写成可选是与签名对上：函数第二参数有 `= {}` 默认值，`{}` 调用是允许的
 *   （那时 allRecords 取到 undefined，下面的 `|| []` 兜住）。
 * @param {Function} [options.source]  () => 记录数组，用来覆盖 collection；
 *                                     页面自己的筛选（学期 / 等级 / 搜索词）在这里做
 * @param {Function} [options.nameOf]  (记录) => 学生姓名，默认 r.studentName
 * @param {Function} [options.dateOf]  (记录) => 日期，默认 r.date
 * @param {Function} [options.keyOf]   (记录) => 分组名，默认按学生班级分组
 * @param {((g:any) => boolean) | null} [options.filterGroups] (分组) => 是否保留；页面自己的分组级筛选。
 *   说明返回值是 boolean：写成 `Function` 会在 `.filter(filterGroups)` 处报「没有匹配的重载」。
 * @param {(a:any, b:any) => number} [options.groupSort] 默认按最近日期倒序。
 *   写成 `Function` 会让 `list.sort(groupSort)` 报错（sort 要的是比较函数这个具体签名）。
 * @param {Function|null} [options.groupExtra]  (记录数组) => 追加到分组上的字段
 *                                          （如预警的黄 / 红条数）
 * @param {Function|null} [options.studentExtra] (记录数组，已按日期倒序, 学生姓名) =>
 *                                          追加到学生行上的字段（如「最近一次的类型」）
 * @param {(a:any, b:any) => number} [options.studentSort] 默认按最近日期倒序（同上）。
 * @param {'collection'|'group'} [options.classStudentsSource]
 *        打开班级抽屉后，学生名单从哪取：
 *          'collection' —— 从未经筛选的原始记录里按班级现取（记过处分 / 学业预警）
 *          'group'      —— 从当前筛选后的分组里取（家长联系 / 谈心谈话）
 *        两者只在「抽屉开着的时候筛选条件变了」这一刻不同：前者照常列出该班，
 *        后者会变成空。这是两组页面本来就有的差异，分别保留而不是擅自统一。
 * @param {boolean} [options.recordsAscending] 学生抽屉里的时间线是否按日期升序，默认 true
 */
export function useGroupDrill(store, {
  collection,
  source,
  nameOf = (/** @type {any} */ r) => r.studentName,
  dateOf = (/** @type {any} */ r) => r.date,
  keyOf = (/** @type {any} */ r) => classNameOf(store, nameOf(r)),
  filterGroups = null,
  groupSort = (/** @type {any} */ a, /** @type {any} */ b) => String(b.lastDate).localeCompare(String(a.lastDate)),
  groupExtra = null,
  studentExtra = null,
  studentSort = (/** @type {any} */ a, /** @type {any} */ b) => String(b.lastDate).localeCompare(String(a.lastDate)),
  classStudentsSource = 'collection',
  recordsAscending = true
} = {}) {
  const allRecords = /** @type {import('vue').ComputedRef<any[]>} */ (computed(() => (source ? source() : store[/** @type {string} */ (collection)]) || []))
  const classKeyOf = (/** @type {any} */ r) => keyOf(r) || UNKNOWN_CLASS

  // ===== 班级卡片 =====
  const classGroups = computed(() => {
    const map = new Map()
    for (const r of allRecords.value) {
      const k = classKeyOf(r)
      let g = map.get(k)
      if (!g) {
        g = { className: k, records: [], students: new Set() }
        map.set(k, g)
      }
      g.records.push(r)
      const name = nameOf(r)
      if (name) g.students.add(name)
    }
    let list = [...map.values()].map(g => ({
      ...g,
      students: [...g.students],
      lastDate: g.records.map(dateOf).sort().at(-1) || '',
      ...(groupExtra ? groupExtra(g.records) : {})
    }))
    if (filterGroups) list = list.filter(filterGroups)
    return list.sort(groupSort)
  })

  // ===== 班级抽屉：该班学生列表 =====
  const classDrawer = ref(false)
  const classDrawerName = ref('')

  const classStudents = computed(() => {
    if (!classDrawerName.value) return []
    const openGroup = classGroups.value.find(g => g.className === classDrawerName.value) || null
    // 候选记录池：两种模式下都是"属于这一组的记录"，区别只在**取哪一份记录**
    const pool = classStudentsSource === 'group'
      ? (openGroup?.records || [])
      : allRecords.value.filter(r => classKeyOf(r) === classDrawerName.value)
    // 名字去重但保住首次出现的顺序（原来用 Map / Set 就是这个效果）
    const names = classStudentsSource === 'group'
      ? [...new Set(openGroup?.students || [])]
      : [...new Set(pool.map(nameOf))]

    return names
      .map(name => {
        const records = pool.filter((/** @type {any} */ r) => nameOf(r) === name)
        // 学生行的「最近一次」（最近日期、最近等级 / 类型）都取自倒序后的第一条
        const desc = [...records].sort((a, b) => String(dateOf(b)).localeCompare(String(dateOf(a))))
        return {
          studentName: name,
          count: records.length,
          lastDate: records.map(dateOf).sort().at(-1) || '',
          ...(studentExtra ? studentExtra(desc, name) : {})
        }
      })
      .sort(studentSort)
  })

  /** @param {any} className */
  function openClass(className) {
    classDrawerName.value = className
    classDrawer.value = true
  }

  // ===== 学生抽屉：该生时间线 =====
  const studentDrawer = ref(false)
  const studentDrawerName = ref('')

  const studentRecords = computed(() => {
    const list = allRecords.value.filter(r => nameOf(r) === studentDrawerName.value)
    return recordsAscending
      ? list.sort((a, b) => String(dateOf(a)).localeCompare(String(dateOf(b))))
      : list.sort((a, b) => String(dateOf(b)).localeCompare(String(dateOf(a))))
  })

  /** @param {any} name */
  function openStudent(name) {
    studentDrawerName.value = name
    studentDrawer.value = true
  }

  return {
    classGroups,
    classDrawer, classDrawerName, classStudents, openClass,
    studentDrawer, studentDrawerName, studentRecords, openStudent
  }
}
