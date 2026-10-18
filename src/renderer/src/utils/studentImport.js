/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 学生名单导入：把解析出来的行并进学生数组。
 *
 * ── 2026-10：这层已经退化成薄封装 ──
 * 通用的那套（按主键认记录、只覆盖表里提供的列、认不出的行报出来）搬去了
 * `utils/importRows.js`，因为成绩/课表/心理导入要面对的是同一批坑，没有一条跟
 * "学生"有关。这里只留下学生这一张表的声明与历史沿革，对外签名与返回值
 * （`{ added, updated, skipped, undo? }`）**逐字未变** —— Students.vue、appStore
 * 的撤销链、以及 tests/studentImport.test.js / tests/importUndo.test.js 都按它写的。
 *
 * 之所以当初要单独一层：解析（importer.js）和规范化（normalize/student.js）本身
 * 都是纯的，真正会出错的是中间那层判断 —— 哪些行该丢、按什么键认同一名学生、
 * 更新时哪些字段不能覆盖。这三件事原先写在 Students.vue 的 openImport() 里，
 * 既测不到，也确实错了：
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
 *      这些关联一次性变成孤儿，且不可逆。现在显式保住原 id。
 *   3. 一行都认不出来时（表头完全对不上）以前照样 push，静默产生空白记录。
 *      现在这类行计入 skipped 并报给用户 —— 宁可告诉用户"跳过 12 行"，
 *      也不要让他以为导进去的是一份名单。
 *   4. 更新时整条 assign 会**用空值覆盖没提供的字段**：normalizeStudent 把缺席的
 *      字段都归成 ''/默认值，于是"导出名单 → 只留学号姓名 → 再导入"会抹掉电话、
 *      班级、宿舍、户籍、家庭情况。以前只给 photo 打了补丁，属修一半；
 *      现在只覆盖名单里真正提供了的字段。
 */
import { mergeRows, undoImportMerge, signature } from './importRows'
import { DATA_SHEETS } from './dataSheets'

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
 * @param {boolean} [options.journal] - 额外返回 `undo` 台账，供"撤销这次导入"用
 * @returns {{added: number, updated: number, skipped: number, undo?: Object}}
 */
export function mergeStudents(students, rows, options = {}) {
  return mergeRows(students, rows, { ...options, sheet: DATA_SHEETS.students })
}

/**
 * 撤销一次导入（`{ addedIds, updated: [{id, before}] }` 台账）。
 *
 * 只认 `id`，与集合无关 —— `store.restoreImport` 对任何集合都复用同一个它。
 * 从 importRows 转出来是为了让老调用方（appStore.js）不改 import 路径。
 */
export { undoImportMerge }

/**
 * @typedef {Object} StudentImportConflict
 * @property {string} key
 * @property {number} rowIndex
 * @property {number} line
 * @property {string} kind
 * @property {string} reason
 * @property {string} name
 * @property {string} studentNo
 * @property {string} className
 * @property {boolean} resolvable
 */

/**
 * 学生名单导入前的冲突检查。
 *
 * `mergeRows` 的既有规则是"学号优先、没有学号看姓名+班级"，这对正常名单是对的；
 * 但它有一个不适合直接放行的角落：同一个学号下姓名/班级变了，或者同名学生出现在
 * 两个班而文件里没写学号。前者很可能是学号填错，后者可能是两个不同的人 ——
 * 两种都不该静默覆盖。这里只做**分类**，不写库；对话框让用户逐条决定
 * 「跳过」还是「按文件更新」，默认跳过。
 *
 * @param {Object[]} students 现有学生名单
 * @param {Object[]} rows 已映射的学生行（键是 studentNo / name / class 这类字段）
 * @param {{ lines?: number[] }} [options]
 * @returns {Array<{key:string,rowIndex:number,line:number,kind:string,reason:string,name:string,studentNo:string,className:string,resolvable:boolean}>}
 */
export function analyzeStudentImportConflicts(students, rows, { lines = [] } = {}) {
  const sheet = DATA_SHEETS.students
  const list = /** @type {Record<string, any>[]} */ (Array.isArray(students) ? students : [])
  const byNo = new Map()
  const byName = new Map()
  for (const student of list) {
    const no = String(student?.studentNo || '').trim()
    const name = String(student?.name || '').trim()
    if (no) byNo.set(no, student)
    if (name) {
      if (!byName.has(name)) byName.set(name, [])
      byName.get(name).push(student)
    }
  }

  const conflicts = /** @type {StudentImportConflict[]} */ ([])
  const seen = new Map()
  ;(Array.isArray(rows) ? rows : []).forEach((raw, rowIndex) => {
    if (!raw || typeof raw !== 'object') return
    const person = sheet.normalize(raw)
    const no = String(person.studentNo || '').trim()
    const name = String(person.name || '').trim()
    const className = String(person.class || '').trim()
    if (!no && !name) return

    const reasons = []
    let kind = ''
    let resolvable = true

    if (no) {
      const existing = byNo.get(no)
      if (existing && (
        String(existing.name || '').trim() !== name ||
        String(existing.class || '').trim() !== className
      )) {
        kind = 'student-no'
        reasons.push(
          `学号 ${no} 在名单里是「${existing.name || '未填姓名'} / ${existing.class || '未填班级'}」，`
          + `文件里是「${name || '未填姓名'} / ${className || '未填班级'}」`
        )
      }
    } else {
      const sameName = byName.get(name) || []
      if (sameName.length > 1) {
        kind = 'same-name'
        resolvable = false
        reasons.push(`名单里有 ${sameName.length} 个「${name}」，文件里没写学号，无法确认是谁`)
      } else if (sameName.length === 1 && String(sameName[0]?.class || '').trim() !== className) {
        kind = 'same-name'
        reasons.push(
          `「${name}」在名单里属于「${sameName[0]?.class || '未填班级'}」，`
          + `文件里写的是「${className || '未填班级'}」，且没有学号`
        )
      }
    }

    const sig = signature(person, sheet)
    const first = sig ? seen.get(sig) : null
    if (first && sig) {
      kind = kind || 'duplicate-row'
      reasons.push(`与文件第 ${first.line} 行是同一名学生（${sig.startsWith('a:') ? '学号相同' : '姓名与班级相同'}）`)
    } else if (sig) {
      seen.set(sig, { rowIndex, line: lines[rowIndex] ?? rowIndex + 2 })
    }

    if (!reasons.length) return
    const line = lines[rowIndex] ?? rowIndex + 2
    conflicts.push({
      key: `${line}:${rowIndex}:${kind}`,
      rowIndex,
      line,
      kind,
      reason: reasons.join('；'),
      name,
      studentNo: no,
      className,
      resolvable
    })
  })

  return conflicts
}

/**
 * 按用户逐条选择过滤冲突行。
 *
 * 默认 `skip`：任何"可能覆盖错人"的行都不该因为用户没注意到而下库。
 * 选择 `overwrite` 的行保留，交给 mergeRows 按既有规则更新。
 *
 * @param {Object[]} rows
 * @param {number[]} lines
 * @param {StudentImportConflict[]} conflicts
 * @param {Record<string,string>} [choices]
 * @returns {{rows:Object[],lines:number[],skipped:Object[]}}
 */
export function resolveConflictRows(rows, lines, conflicts, choices = {}) {
  const byIndex = new Map((conflicts || []).map(c => [c.rowIndex, c]))
  const keptRows = /** @type {Object[]} */ ([])
  const keptLines = /** @type {number[]} */ ([])
  const skipped = /** @type {StudentImportConflict[]} */ ([])
  ;(Array.isArray(rows) ? rows : []).forEach((row, i) => {
    const conflict = byIndex.get(i)
    if (!conflict) {
      keptRows.push(row)
      keptLines.push(lines?.[i] ?? i + 2)
      return
    }
    if (choices[conflict.key] === 'overwrite' && conflict.resolvable !== false) {
      keptRows.push(row)
      keptLines.push(lines?.[i] ?? i + 2)
    } else {
      skipped.push(conflict)
    }
  })
  return { rows: keptRows, lines: keptLines, skipped }
}
