/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 学生档案的数据健康层。
 *
 * 目标：让「学生 = 唯一事实源」成立。学生档案是所有业务记录（考勤/成绩/谈话/
 * 心理/处分/资助/就业/住宿…）的根，这里的三个职责保证"从哪改都同步、不串档"：
 *
 *  1. **体检**：找出关联记录里 `studentId` 缺失、`studentId` 失联（指向不存在的
 *     学生）、或只剩姓名可匹配（→ 同名就会串档）的问题。
 *  2. **回填**：给存量记录按姓名精确回填 `studentId`。只有姓名唯一命中时才回填，
 *     同名命中多个则跳过、留给人工处理，绝不猜。
 *  3. **级联**：学生改名时同步所有关联记录的 `studentName`；删除学生时可选择
 *     级联清理或保留为无主记录。
 *
 * 关联键口径与 `utils/studentProfile.js#matchByStudent` 保持一致：`id 或姓名`
 * 双命中。字段兼容下划线旧命名（`student_id` / `student_name`）。
 */

import { splitNames, joinNames } from './nameList'

/**
 * 所有"挂到学生名下的业务集合"。每个元素是 store 上的一个集合 key，
 * 以及读学生关联时兜底的字段名（先新后旧）。
 */
export const STUDENT_COLLECTIONS = [
  { key: 'talks', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'attendance', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'focus', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'psych', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'warnhelp', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'pcontact', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'discipline', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'honor', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'finance', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'compAwards', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'party', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'org', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'graduate', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'safety', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'leave', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'stay', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'scores', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'zongce', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'compWorks', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] }
]

/**
 * 只在**内容里提到**学生姓名、并没有 studentId 关联的集合。
 *
 * 它们必须和 STUDENT_COLLECTIONS 分开：上面那张表的每一项都按
 * `studentId`（退而求其次按 `studentName`）认人，体检和回填都以此为口径。
 * 而
 *   · `dorm`    记录是**房间**：成员是一串姓名（还有 leader / safety 明细），
 *     房间自己没有 studentId；
 *   · `meeting` 记录是**一次班会**：`host` 是主持人姓名，同样没有 studentId。
 * 把这两张表混在一起，每一个房间、每一次班会都会被判成"缺 studentId"+"无主记录"
 * —— 体检页的数字直接被这类假阳性淹没，真正该处理的孤儿反而看不见。
 *
 * 改名级联要按各自的字段单独处理（见 syncStudentRename）；
 * 删除学生时只清宿舍成员（见 detachStudent）。
 */
export const NAME_MENTION_COLLECTIONS = ['dorm', 'meeting']

/** 取记录上第一个有值的字段。
 * @param {any} rec
 * @param {any} keys
 */
function pickKey(rec, keys) {
  for (const k of keys) {
    const v = rec?.[k]
    if (v !== undefined && v !== null && String(v).trim() !== '') return v
  }
  return ''
}

/**
 * 建「姓名 → 学生列表」与「学生 id 集合」两个索引。
 *
 * **必须同时索引往届生**：毕业生从 students 移到 alumni 之后，他们的谈话、
 * 成绩、就业记录仍然合理地指向自己的 studentId/姓名。只索引 students 的话，
 * 这些记录会被整批报成"无主"，体检页会催着辅导员去清理根本没问题的东西。
 * @param {any} students
 * @param {any[]} alumni
 */
function buildIndexes(students, alumni = []) {
  const nameIndex = new Map()
  const idSet = new Set()
  for (const s of [...(students || []), ...(alumni || [])]) {
    if (!s) continue
    idSet.add(String(s.id))
    if (s.name) {
      const arr = nameIndex.get(s.name) || []
      arr.push(s)
      nameIndex.set(s.name, arr)
    }
  }
  return { nameIndex, idSet }
}

/**
 * 体检：统计每个关联集合的问题，并列出无主记录与同名串档风险。
 *
 * @returns {{
 *   studentCount: number,
 *   missingIdTotal: number,   // 缺 studentId 的记录数
 *   orphanTotal: number,      // 既无有效 id 又无法按姓名唯一命中的记录数
 *   collections: Object,      // 每个集合的 { total, missingId, orphan }
 *   orphans: any[],           // 无主记录明细
 *   ambiguousNames: any[],    // 同名学生（串档风险）
 *   mentionOnlyCollections: string[] // 有意不纳入统计的集合（见 NAME_MENTION_COLLECTIONS）
 * }}
 * @param {any} store
 */
export function auditStudentRelations(store) {
  const students = store.students || []
  const { nameIndex, idSet } = buildIndexes(students, store.alumni)

  /** @type {Record<string, any>} */
  const collections = {}
  const orphans = []
  let missingIdTotal = 0
  let orphanTotal = 0

  for (const c of STUDENT_COLLECTIONS) {
    const list = store[c.key] || []
    let missingId = 0
    let orphan = 0
    for (const rec of list) {
      const id = pickKey(rec, c.idKeys)
      const name = pickKey(rec, c.nameKeys)
      if (!id) { missingId++; missingIdTotal++ }

      let matched = false
      if (id && idSet.has(String(id))) {
        matched = true
      } else if (name) {
        const cands = nameIndex.get(String(name))
        if (cands && cands.length === 1) matched = true
      }
      if (!matched) {
        orphan++
        orphanTotal++
        orphans.push({ collection: c.key, name, id: rec.id || '' })
      }
    }
    collections[c.key] = { total: list.length, missingId, orphan }
  }

  const ambiguousNames = [...nameIndex.entries()]
    .filter(([, arr]) => arr.length > 1)
    .map(([name, arr]) => ({ name, count: arr.length }))

  return {
    studentCount: students.length,
    missingIdTotal,
    orphanTotal,
    collections,
    orphans,
    ambiguousNames,
    // 显式把"有意没统计的集合"回给调用方：体检页要能说明"宿舍/班会不按学生关联"，
    // 免得日后有人看到 collections 里没有 dorm 又把它们加回去。
    mentionOnlyCollections: [...NAME_MENTION_COLLECTIONS]
  }
}

/**
 * 迁移预检（T3-C1）：只读，不写库。
 * 把每条关联记录分成：已有效 / 可按唯一姓名回填 / 同名歧义 / 无主。
 * 与 backfillStudentIds 的判定口径一致，但返回可导出的明细，供用户先确认再写。
 *
 * @returns {{
 *   totalRecords:number, studentCount:number, validTotal:number, missingIdTotal:number,
 *   fixableTotal:number, ambiguousTotal:number, orphanTotal:number,
 *   collections:Object, fixes:any[], ambiguous:any[], orphans:any[]
 * }}
 * @param {any} store
 */
export function planStudentIdBackfill(store) {
  const students = store.students || []
  const { nameIndex, idSet } = buildIndexes(students, store.alumni)
  /** @type {Record<string, any>} */
  const collections = {}
  const fixes = []
  const ambiguous = []
  const orphans = []
  let totalRecords = 0
  let validTotal = 0
  let missingIdTotal = 0
  let fixableTotal = 0
  let ambiguousTotal = 0
  let orphanTotal = 0

  for (const c of STUDENT_COLLECTIONS) {
    const list = store[c.key] || []
    let valid = 0
    let missingId = 0
    let fixable = 0
    let ambiguousCount = 0
    let orphan = 0
    for (const rec of list) {
      totalRecords++
      const id = pickKey(rec, c.idKeys)
      const name = pickKey(rec, c.nameKeys)
      if (!id) missingId++
      if (id && idSet.has(String(id))) {
        valid++
        validTotal++
        continue
      }
      const cands = name ? nameIndex.get(String(name)) : null
      if (cands && cands.length === 1) {
        fixable++
        fixableTotal++
        fixes.push({
          collection: c.key,
          recordId: String(rec.id || ''),
          name,
          before: id ? String(id) : '',
          after: String(cands[0].id)
        })
      } else if (cands && cands.length > 1) {
        ambiguousCount++
        ambiguousTotal++
        ambiguous.push({
          collection: c.key,
          recordId: String(rec.id || ''),
          name,
          count: cands.length
        })
      } else {
        orphan++
        orphanTotal++
        orphans.push({ collection: c.key, name, id: rec.id || '' })
      }
    }
    missingIdTotal += missingId
    collections[c.key] = { total: list.length, valid, missingId, fixable, ambiguous: ambiguousCount, orphan }
  }

  return {
    totalRecords,
    studentCount: students.length,
    validTotal,
    missingIdTotal,
    fixableTotal,
    ambiguousTotal,
    orphanTotal,
    collections,
    fixes,
    ambiguous,
    orphans
  }
}

/**
 * 把一条同名歧义记录显式绑定到选中的学生（T3-C3）。
 * 只写 studentId，不改姓名；用于体检页逐条处理，不猜同名。
 *
 * @param {Record<string, any>} store
 * @param {{collection:string, recordId:string, studentId:string}} input
 * @returns {{changed:boolean, collection:string, recordId:string, name:string, studentId:string}}
 */
export function bindStudentIdToRecord(store, { collection, recordId, studentId }) {
  const c = STUDENT_COLLECTIONS.find(x => x.key === collection)
  if (!c) throw new Error(`未知的学生记录集合：${collection}`)
  const list = store[collection] || []
  const rec = list.find((/** @type {any} */ r) => String(r.id) === String(recordId))
  if (!rec) throw new Error('记录已不在本机，请重新体检')
  const student = [...(store.students || []), ...(store.alumni || [])]
    .find(s => String(s.id) === String(studentId))
  if (!student) throw new Error('选中的学生已不在档案里')
  const before = pickKey(rec, c.idKeys)
  rec[c.idKeys[0]] = String(studentId)
  if (typeof store.markDirty === 'function') store.markDirty(collection)
  return {
    changed: String(before || '') !== String(studentId),
    collection,
    recordId: String(recordId),
    name: String(student.name || pickKey(rec, c.nameKeys) || ''),
    studentId: String(studentId)
  }
}

/**
 * 回填：给"缺 id 或 id 失联"的记录按姓名回填 `studentId`。
 * 只有姓名唯一命中时才写；同名命中多个或找不到 → 跳过。可多次运行，幂等。
 *
 * @returns {{ fixed:number, ambiguousSkipped:number, noName:number, collectionsTouched:string[],
 *   changes: Array<{collection:string, recordId:string, name:string, before:string, after:string}> }}
 * @param {any} store
 */
export function backfillStudentIds(store) {
  const students = store.students || []
  const { nameIndex, idSet } = buildIndexes(students, store.alumni)

  let fixed = 0
  let ambiguousSkipped = 0
  let noName = 0
  const touched = new Set()
  /** @type {Array<{collection:string, recordId:string, name:string, before:string, after:string}>} */
  const changes = []

  for (const c of STUDENT_COLLECTIONS) {
    const list = store[c.key] || []
    let dirty = false
    for (const rec of list) {
      const id = pickKey(rec, c.idKeys)
      const name = pickKey(rec, c.nameKeys)
      if (id && idSet.has(String(id))) continue // 已正确关联，跳过
      if (!name) { noName++; continue }
      const cands = nameIndex.get(String(name))
      if (!cands || cands.length !== 1) { ambiguousSkipped++; continue }
      rec[c.idKeys[0]] = cands[0].id
      changes.push({
        collection: c.key,
        recordId: String(rec.id || ''),
        name,
        before: '',
        after: String(cands[0].id)
      })
      fixed++
      dirty = true
    }
    if (dirty) touched.add(c.key)
  }

  for (const k of touched) store.markDirty(k)
  return { fixed, ambiguousSkipped, noName, collectionsTouched: [...touched], changes }
}

/**
 * 学生改名后，把所有关联记录里的 `studentName` 同步成新名。
 * 归属判定：优先 `studentId` 精确命中；没有 id 时才用旧姓名兜底（覆盖历史脏数据）。
 *
 * @returns {number} 同步了多少条记录
 * @param {any} store
 * @param {any} student
 * @param {any} oldName
 */
export function syncStudentRename(store, student, oldName) {
  if (!student?.id || !student.name) return 0
  let updated = 0
  const touched = new Set()

  // 1) 标准关联记录：把 studentName 字段改成新名字
  for (const c of STUDENT_COLLECTIONS) {
    const list = store[c.key] || []
    let dirty = false
    for (const rec of list) {
      const id = pickKey(rec, c.idKeys)
      const name = pickKey(rec, c.nameKeys)
      const belongs = (id && String(id) === String(student.id)) ||
        (!id && oldName && String(name) === String(oldName))
      if (belongs && String(name) !== String(student.name)) {
        rec[c.nameKeys[0]] = student.name
        updated++
        dirty = true
      }
    }
    if (dirty) touched.add(c.key)
  }

  // 2) 只按姓名提及学生的记录（NAME_MENTION_COLLECTIONS）：字段各不相同，
  //    逐个处理，不能走上面那套"改 studentName"的通用逻辑。
  for (const rec of store.dorm || []) {
    let dirty = false
    // 成员是一串姓名，可能用顿号也可能用逗号分隔 —— 走共享的 splitNames
    const members = splitNames(rec.members)
    if (oldName && members.includes(oldName)) {
      rec.members = joinNames(members.map(n => n === oldName ? student.name : n))
      updated++
      dirty = true
    }
    if (oldName && rec.leader === oldName) {
      rec.leader = student.name
      updated++
      dirty = true
    }
    if (Array.isArray(rec.safety)) {
      rec.safety.forEach((/** @type {any} */ sr) => {
        if (oldName && sr.studentName === oldName) { sr.studentName = student.name; updated++; dirty = true }
      })
    }
    if (dirty) touched.add('dorm')
  }
  // 主题班会的主持人
  for (const rec of store.meeting || []) {
    if (oldName && rec.host === oldName) {
      rec.host = student.name
      updated++
      touched.add('meeting')
    }
  }

  for (const k of touched) store.markDirty(k)
  return updated
}

/**
 * 删除学生后处理关联记录。
 *
 * 宿舍要单独说一句：`dorm` 记录是**房间**不是个人记录 —— 成员是一串姓名，
 * 房间本身没有 studentId/studentName，所以上面那两轮（级联删记录 / 清 id）
 * 对它都不生效，成员名字会原样留着。后果是这个学生明明已经删了，却还占着床位
 * （"满员/空 K 位"跟着错），而且 `studentByName` 查不到他，界面上会把他标成
 * 「其他辅导员」的学生。所以两种模式下都把他从成员里摘掉 ——
 * 床位占用是"当下事实"，不是历史记录，留一个不存在的人只会在每次看这张卡时误导人。
 *
 * @param {Object} options
 * @param {boolean} options.cascade  true 时连同删除该生所有关联记录；
 *                                   false 时保留记录、但清空其 studentId（变无主，可在体检里清理）
 * @returns {{ affected: number, rooms: string[] }}
 *   affected 受影响的记录数（cascade=删除数 / 保留=清 id 数），不含宿舍成员；
 *   rooms    被摘掉成员的宿舍显示名（如 `['3-412']`），没动过则为空数组
 * @param {any} store
 * @param {any} student
 */
export function detachStudent(store, student, { cascade = false } = {}) {
  if (!student?.id) return { affected: 0, rooms: [] }
  let affected = 0
  const touched = new Set()
  for (const c of STUDENT_COLLECTIONS) {
    const list = store[c.key] || []
    if (!list.length) continue
    if (cascade) {
      const before = list.length
      store[c.key] = list.filter((/** @type {any} */ rec) => {
        const id = pickKey(rec, c.idKeys)
        const name = pickKey(rec, c.nameKeys)
        return !(id && String(id) === String(student.id)) && String(name) !== String(student.name)
      })
      affected += before - store[c.key].length
      if (store[c.key].length !== before) touched.add(c.key)
    } else {
      let dirty = false
      for (const rec of list) {
        if (pickKey(rec, c.idKeys) && String(pickKey(rec, c.idKeys)) === String(student.id)) {
          // 两个 id 键都要清。`idKeys` 之所以是数组，就是因为历史上
          // `studentId` 与 `student_id` 两种写法并存、不同入口录进来的记录
          // 用哪个不确定。只清第一个会留下另一半：记录看着"已摘除"（按
          // idKeys[0] 读是空的），可删除学生后再导入一份同名档案、或某个
          // 还认 idKeys[1] 的路径一比对，它就又认回这个学生了。级联分支用的
          // pickKey 本来就两个都看，保留分支必须对齐，否则同一个函数在两种
          // 模式下语义不同。
          for (const k of c.idKeys) rec[k] = ''
          affected++
          dirty = true
        }
      }
      if (dirty) touched.add(c.key)
    }
  }

  // 宿舍成员清理（两种模式都做，见上面的说明）
  const rooms = []
  for (const rec of store.dorm || []) {
    let dirty = false
    const names = splitNames(rec.members)
    const drop = names.indexOf(student.name)
    if (drop >= 0) {
      rec.members = joinNames(names.filter((_, i) => i !== drop))
      // beds 与 members 按下标对齐（Dorm.vue 的 bedList 就是这么读的），
      // 成员挪走一位，床号数组也要跟着挪，否则剩下的成员会串到别人的床号上。
      if (Array.isArray(rec.beds) && drop < rec.beds.length) rec.beds.splice(drop, 1)
      dirty = true
    }
    if (rec.leader === student.name) {
      rec.leader = ''
      dirty = true
    }
    if (Array.isArray(rec.safety)) {
      const before = rec.safety.length
      rec.safety = rec.safety.filter((/** @type {any} */ sr) => sr?.studentName !== student.name)
      if (rec.safety.length !== before) dirty = true
    }
    if (dirty) {
      rooms.push([rec.building, rec.room].filter(Boolean).join('-') || rec.room || '未命名宿舍')
      touched.add('dorm')
    }
  }

  for (const k of touched) store.markDirty(k)
  return { affected, rooms }
}
