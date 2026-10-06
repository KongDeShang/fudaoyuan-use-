/**
 * 学生名单导入：把解析出来的行并进学生数组。
 *
 * 为什么单独一层：解析（importer.js）和规范化（normalize/student.js）本身都是纯的，
 * 真正会出错的是中间那层判断 —— 哪些行该丢、按什么键认同一名学生、更新时哪些
 * 字段不能覆盖。这三件事原先写在 Students.vue 的 openImport() 里，既测不到，也确实错了：
 *
 *   1. 解析是 view 里手写的一套（`text.split('\n')` 切行、`line.split(',')` 切列），
 *      并把表头原名直接当字段名（`obj['学号'] = ...`）。而 normalizeStudent 只认
 *      studentNo / name / phone 这类键，于是「学号」「姓名」一个都对不上 ——
 *      用设置页下发的模板导入，每一条都变成**空白学生**：姓名、学号全为空，
 *      内容整体进了 customFields，界面还报"成功导入 N 条"。改用 importer.js 的
 *      matchColumn 做表头映射后，这一层才对得上。
 *   2. 更新已有记录时是 `Object.assign(target, student)`，而 student 是
 *      normalizeStudent(raw) 的产物、带着一个新生成的 id —— 于是**学生的 id 被换掉**。
 *      谈话、考勤、成绩、关注、处分全都按 studentId 挂在学生上，换 id 等于把
 *      这些关联一次性变成孤儿，且不可逆。这里显式保住原 id。
 *   3. 一行都认不出来时（表头完全对不上）以前照样 push，静默产生空白记录。
 *      现在这类行计入 skipped 并报给用户 —— 宁可告诉用户"跳过 12 行"，
 *      也不要让他以为导进去的是一份名单。
 *   4. 更新时整条 assign 会**用空值覆盖没提供的字段**：normalizeStudent 把缺席的
 *      字段都归成 ''/默认值，于是"导出名单 → 只留学号姓名 → 再导入"会抹掉电话、
 *      班级、宿舍、户籍、家庭情况。以前只给 photo 打了补丁，属修一半；
 *      现在只覆盖名单里真正提供了的字段（见下面 patch 那段）。
 */
import { normalizeStudent } from './normalize'
import { uid } from './dates'

/**
 * 把行合并进学生数组。
 *
 * **入参 rows 必须是 importer 解析之后的行**（键已映射成 studentNo / name / phone
 * 这类英文名），不是原始表头 —— 表头到字段名的映射是 matchColumn 的职责。
 * 所以调用方一律走 `importFromFile(file)`，别把原始对象直接递进来：那样 normalizeStudent
 * 一个键都认不出，全部行都会被判成无效行。
 *
 * @param {Object[]} students - store.students（原地修改，dryRun 时不动）
 * @param {Object[]} rows - importer.js 的解析结果
 * @param {Object} [options]
 * @param {boolean} [options.dryRun] - 只统计不落库，用于导入前的确认框
 * @param {boolean} [options.journal] - 额外返回 `undo` 台账（见下），供"撤销这次导入"用
 * @returns {{added: number, updated: number, skipped: number, undo?: Object}}
 *
 * dryRun 与真跑共用同一段逻辑：确认框里数出来的数字，就是接下来真正会发生的事。
 * 拆成"先数一遍、再跑一遍"两份代码，迟早会数得和跑得不一样。
 *
 * `journal: true` 时返回 `stat.undo = { addedIds, updated: [{id, before}] }`：
 * 导错一份名单（选错文件、表头串了列）以前只能靠备份回退，而备份是"最近一次"，
 * 中间的手动改动会一起退掉。台账记下"哪些是这次新加的 id、哪些是被覆盖过的记录
 * 的原样"，`undoImportMerge` 就能把这次导入整体抹掉（审查 D2）。
 * 台账里存的是**深拷贝**，和 useCrud 的删除快照同一条理由：存引用的话，
 * 之后对记录的每一次编辑都会跟着改台账，撤销就回不到导入前了。
 */
export function mergeStudents(students, rows, options = {}) {
  const { dryRun = false, journal = false } = options
  const stat = { added: 0, updated: 0, skipped: 0 }
  // 只在真跑且要求台账时才记 —— dryRun 是"试跑在副本上"，记了也没有对应的落库
  const undo = journal && !dryRun ? { addedIds: [], updated: [] } : null

  // dryRun 在副本上试跑，避开"统计一次、真跑一次"两套实现
  const target = dryRun ? students.map(s => ({ ...s })) : students

  for (const raw of rows) {
    const incoming = normalizeStudent(raw)

    // 姓名和学号都空 = 表头一个字段都没匹配上，导进去只会多一条空白学生
    if (!incoming.name && !incoming.studentNo) {
      stat.skipped++
      continue
    }

    const idx = findExisting(target, incoming)
    if (idx >= 0) {
      const existing = target[idx]
      // 只覆盖**这份名单真正提供了的字段**。
      //
      // normalizeStudent 会把没提供的字段一律归成空串或默认值（status → '在读'、
      // eduYears → 4、createdAt → 今天），所以 `Object.assign(existing, incoming)`
      // 等于"用一份只有学号+姓名的名单，把已有学生的电话、班级、宿舍、户籍、
      // 家庭情况、自定义字段连同照片一起抹掉"，而界面只报"更新 N 条"。
      // 以前只给 photo 打了补丁，属修一半。
      //
      // 行的键是 matchColumn 映射后的**规范字段名**（importer.js 的 SYNONYMS），
      // 与 normalizeStudent 的输出键同名，所以直接看行里有哪几个键就知道
      // "这份名单提供了什么"。表里没有的列，自然什么都不动。
      const patch = {}
      for (const key of Object.keys(raw)) {
        // id / createdAt 单独处理，不让它们进这一轮
        if (key !== 'id' && key !== 'createdAt' && key in incoming) patch[key] = incoming[key]
      }
      // 台账要在覆盖**之前**记：这一份就是导入前的样子
      if (undo) undo.updated.push({ id: existing.id, before: snapshot(existing) })
      Object.assign(existing, patch, {
        // id 必须保住：所有关联记录都按 studentId 挂在这条学生上
        id: existing.id,
        // 创建时间也不该被一次导入改写
        createdAt: existing.createdAt || incoming.createdAt
      })
      stat.updated++
    } else {
      // 新增前先确认 incoming.id 没被占用。
      // 典型来路是「导出学生 JSON → 改了学号 → 再导入」：还是同一个人，id 没变、
      // 学号变了，按学号认不出是同一人，于是走到这一支 —— 两条学生记录共用一个
      // id。之后所有按 id 的编辑/删除（列表、档案抽屉、级联清理）都只命中第一条，
      // 第二条变成改不动也删不掉的幽灵学生。
      if (target.some(s => s.id === incoming.id)) incoming.id = uid('stu')
      target.push(incoming)
      if (undo) undo.addedIds.push(incoming.id)
      stat.added++
    }
  }

  if (undo) stat.undo = undo
  return stat
}

/**
 * 撤销一次导入：把新增的删掉、把被覆盖的还原成导入前的样子。
 *
 * 与 `mergeStudents` 拆开，是为了让"导入"和"撤销导入"各自都是纯函数 ——
 * 撤销这件事最怕的是"看起来回去了、其实留着一点痕迹"（半份的名单比不撤销更难查）。
 * 所以下面两位都要还原到**字段级**：导入新填上的键要删掉，不然会留下一个
 * 导入前不存在的空字段。
 *
 * @param {Object[]} students - store.students（原地修改）
 * @param {{addedIds: string[], updated: {id: string, before: Object}[]}} journal - mergeStudents 的 stat.undo
 * @returns {{removed: number, restored: number, missing: number}}
 *   missing = 台账里有、现在却找不到的记录（用户导入后又自己删了/改了 id）；
 *   不因此整体失败 —— 能撤多少撤多少，把数量如实报给用户。
 */
export function undoImportMerge(students, journal) {
  const out = { removed: 0, restored: 0, missing: 0 }
  if (!Array.isArray(students) || !journal) return out

  for (const u of journal.updated || []) {
    const cur = students.find(s => s && s.id === u.id)
    if (!cur || !u.before || typeof u.before !== 'object') { out.missing++; continue }
    // 导入给这条记录新加的字段（before 里没有的键）要一并撤掉
    for (const key of Object.keys(cur)) {
      if (!(key in u.before)) delete cur[key]
    }
    Object.assign(cur, u.before)
    out.restored++
  }

  for (const id of journal.addedIds || []) {
    const idx = students.findIndex(s => s && s.id === id)
    if (idx < 0) { out.missing++; continue }
    students.splice(idx, 1)
    out.removed++
  }

  return out
}

/** 台账里的快照：深拷贝（同 useCrud 的删除快照），序列化不了就退回浅拷贝 */
function snapshot(record) {
  try {
    return JSON.parse(JSON.stringify(record))
  } catch (_) {
    return { ...record }
  }
}

/**
 * 找同一名学生：优先按学号，学号为空时退回"姓名 + 班级"。
 *
 * 学号为空的行如果也只比学号，每次导入都会新增一条 —— 同一份名单导两遍就堆两倍的人。
 * 只比姓名则会误合并同名的两个人，所以再要求班级也相同。
 */
function findExisting(students, incoming) {
  if (incoming.studentNo) {
    return students.findIndex(s => s.studentNo && s.studentNo === incoming.studentNo)
  }
  return students.findIndex(
    s => !s.studentNo && s.name === incoming.name && (s.class || '') === (incoming.class || '')
  )
}
