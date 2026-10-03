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
  { key: 'compWorks', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'dorm', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] },
  { key: 'meeting', idKeys: ['studentId', 'student_id'], nameKeys: ['studentName', 'student_name'] }
]

/** 取记录上第一个有值的字段。 */
function pickKey(rec, keys) {
  for (const k of keys) {
    const v = rec?.[k]
    if (v !== undefined && v !== null && String(v).trim() !== '') return v
  }
  return ''
}

/** 建「姓名 → 学生列表」与「学生 id 集合」两个索引。 */
function buildIndexes(students) {
  const nameIndex = new Map()
  const idSet = new Set()
  for (const s of students) {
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
 *   orphans: Array,           // 无主记录明细
 *   ambiguousNames: Array     // 同名学生（串档风险）
 * }}
 */
export function auditStudentRelations(store) {
  const students = store.students || []
  const { nameIndex, idSet } = buildIndexes(students)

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

  return { studentCount: students.length, missingIdTotal, orphanTotal, collections, orphans, ambiguousNames }
}

/**
 * 回填：给"缺 id 或 id 失联"的记录按姓名回填 `studentId`。
 * 只有姓名唯一命中时才写；同名命中多个或找不到 → 跳过。可多次运行，幂等。
 *
 * @returns {{ fixed:number, ambiguousSkipped:number, noName:number, collectionsTouched:string[] }}
 */
export function backfillStudentIds(store) {
  const students = store.students || []
  const { nameIndex, idSet } = buildIndexes(students)

  let fixed = 0
  let ambiguousSkipped = 0
  let noName = 0
  const touched = new Set()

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
      fixed++
      dirty = true
    }
    if (dirty) touched.add(c.key)
  }

  for (const k of touched) store.markDirty(k)
  return { fixed, ambiguousSkipped, noName, collectionsTouched: [...touched] }
}

/**
 * 学生改名后，把所有关联记录里的 `studentName` 同步成新名。
 * 归属判定：优先 `studentId` 精确命中；没有 id 时才用旧姓名兜底（覆盖历史脏数据）。
 *
 * @returns {number} 同步了多少条记录
 */
export function syncStudentRename(store, student, oldName) {
  if (!student?.id || !student.name) return 0
  let updated = 0
  const touched = new Set()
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
      // 宿舍记录特殊：成员是姓名串，另有宿舍长与安全记录（细化到个人）
      if (c.key === 'dorm' && (belongs || rec.members?.includes(oldName))) {
        if (typeof rec.members === 'string' && rec.members.includes(oldName)) {
          // 用共享的 splitNames：老数据可能用逗号分隔，只 split('、') 会切不开
          rec.members = joinNames(splitNames(rec.members).map(n => n === oldName ? student.name : n))
          updated++
          dirty = true
        }
        if (rec.leader === oldName) {
          rec.leader = student.name
          updated++
          dirty = true
        }
        if (Array.isArray(rec.safety)) {
          rec.safety.forEach(sr => {
            if (sr.studentName === oldName) { sr.studentName = student.name; updated++; dirty = true }
          })
        }
      }
      // 主题班会的主持人姓名
      if (c.key === 'meeting' && rec.host === oldName) {
        rec.host = student.name
        updated++
        dirty = true
      }
    }
    if (dirty) touched.add(c.key)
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
      store[c.key] = list.filter((rec) => {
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
          rec[c.idKeys[0]] = ''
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
      rec.safety = rec.safety.filter(sr => sr?.studentName !== student.name)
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
