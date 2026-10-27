/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 数据体检中心（模块 3）
 *
 * 站在辅导员视角检查本机数据的**真实缺口**，而不是罗列"有哪些数据"：
 * 学生档案的关键字段有没有填（学号/紧急联系人/家庭情况），各记录栏目里
 * 有没有"没关联到学生"的无主记录。体检结果给的是可执行的下一步
 * （「先去学生档案补全联系人」），不是一份夸数据量的流水账。
 *
 * 设计约束：
 *   · 只查**对办公有实际影响**的缺口，不追求字段全覆盖 —— 每多一项"必查字段"
 *     就多一处误报（比如"成绩缺日期"对按学期管理的成绩毫无意义）。
 *   · 学生档案字段以 demo.js 实际生成/界面实际使用的为准（姓名/学号/班级/性别/
 *     紧急联系人/家庭情况），不以 schema.js 的 STUDENT_FIELDS 为准 —— 已知两者
 *     不一致（nativePlace 对不上），体检不是用来仲裁 schema 的。
 *   · 涉及学生姓名处一律带班级标识（全局约定），名单超 4 人截断并注明余量。
 *   · 例外是**写法**两条（民族/年级）：那查的不是"缺没缺"而是"同一个事实被写成
 *     了两种"。它们只在界面之外的地方现形（按民族统计多出一行），所以必须由
 *     体检代看；口径见 normalize/dict.js。
 */

import { auditStudentRelations } from '../utils/studentDataHealth'
import { isStandardGrade, isStandardNation } from '../utils/normalize/dict'

/** 体检一个学生档案字段：缺多少人、前几名名单（带班级） */
/**
 * @param {any[]} students
 * @param {(s: any) => boolean} test
 * @param {any} label
 */
function missingOf (students, test, label) {
  const bad = students.filter(test)
  return {
    label,
    count: bad.length,
    names: bad.slice(0, 4).map(s => `${s.name}（${s.class || '未分班'}）`).join('、'),
    rest: bad.length - 4
  }
}

const NAME_RE = /\S/

/**
 * 全量体检。
 *
 * @param {Record<string, any>} store 纯数据 store（students + 各记录集合）
 * @returns {{
 *   studentIssues: Array<{label: string, count: number, names: string, rest: number}>,
 *   orphanIssues:  Array<{label: string, count: number}>,
 *   totalStudents: number, totalOrphans: number,
 *   ok: boolean, grade: string,
 *   issueKinds: number, scopeCount: number, ambiguousCount: number
 * }}
 *   后三个是**实现一直在返回、文档漏了**的（类型检查逮到的）：
 *   issueKinds 是问题类别数（界面那句「共发现 N 类问题」用的就是它），
 *   scopeCount 是查了几类记录，ambiguousCount 是重名数。
 */
export function runDataHealth (store) {
  const students = store.students || []
  const total = students.length
  const studentIssues = []
  if (total) {
    studentIssues.push(missingOf(students, s => !s || !s.studentNo, '学号未填写'))
    studentIssues.push(missingOf(students, s => !s || !NAME_RE.test(s.emergencyPhone || ''), '紧急联系人电话未填写'))
    studentIssues.push(missingOf(students, s => !s || !s.family || !s.family.count, '家庭情况未收集'))
    // 下面两条查的不是"填没填"，而是**写法**：`汉`/`汉族 `（尾随空格）、`2024`
    // 这类值单看界面上完全正常，只有按民族/年级统计时才现形 —— 同一个事实被
    // 拆成两行。归一本身已经在 normalizeStudent 里做了（读备份/导入/表单三个
    // 入口全覆盖），所以还能捞到，就说明这条数据**绕过了构造口**写进来
    // （示例数据、手改的 JSON、别处直接 assign）。空值不算，那是"没填"，
    // 由前三条负责。
    studentIssues.push(missingOf(students, s => !s || (s.nation && !isStandardNation(s.nation)), '民族写法不在字典内'))
    studentIssues.push(missingOf(students, s => !s || (s.grade && !isStandardGrade(s.grade)), '年级写法不规范（应为「2024级」）'))
  }

  // 各记录栏目里"没关联到学生"的无主记录。
  // 判定统一走 studentDataHealth 的 auditStudentRelations（id 无效且姓名无法
  // 唯一命中才算无主）—— 与"回填/改名级联"同一套索引，避免体检页和修复
  // 工具各说各话（模块 H 合并前这里只看 studentName 是否为空，会漏掉
  // "id 指向已删学生"的失联记录，也会把 store 里驼峰 key 的 compAwards/
  // compWorks 静默漏扫）。
  /** @type {Record<string, string>} */
  const SCOPE_LABELS = {
    talks: '谈心谈话', scores: '成绩', psych: '心理摸排',
    warnhelp: '学业预警', finance: '家庭困难', honor: '评优榜样',
    discipline: '记过处分', safety: '安全事件',
    compAwards: '竞赛获奖', compWorks: '科创成果',
    party: '党团发展', org: '班团组织',
    leave: '假期动向', stay: '校外住宿', pcontact: '家长联系',
    graduate: '毕业去向', focus: '重点学生', attendance: '考勤'
  }
  const audit = auditStudentRelations(store)
  const orphanIssues = []
  let totalOrphans = 0
  for (const key of Object.keys(SCOPE_LABELS)) {
    const meta = (/** @type {Record<string, any>} */ (audit.collections))[key]
    if (!meta) continue
    if (meta.orphan) {
      orphanIssues.push({ label: SCOPE_LABELS[key], count: meta.orphan })
      totalOrphans += meta.orphan
    }
  }

  const issueKinds = studentIssues.filter(i => i.count > 0).length + orphanIssues.length
  const ok = issueKinds === 0
  const grade = ok ? '数据质量良好'
    : issueKinds <= 2 ? '基本完善，个别缺口'
      : '有待补全，建议尽快处理'
  return { studentIssues, orphanIssues, totalStudents: total, totalOrphans, ok, grade, issueKinds, scopeCount: Object.keys(SCOPE_LABELS).length, ambiguousCount: audit.ambiguousNames.length }
}

/** 把体检结果组装成 AI 回答草稿
 * @param {any} report
 */
export function buildDataHealthDraft (report) {
  const lines = ['数据体检 · 本机数据算出']
  lines.push(`体检范围：${report.totalStudents} 名学生、${report.scopeCount || 18} 个记录栏目`)
  let found = false
  for (const it of report.studentIssues) {
    if (!it.count) {
      lines.push(`✅ ${it.label}：全部齐全`)
      continue
    }
    found = true
    const more = it.rest > 0 ? `，另有 ${it.rest} 人` : ''
    lines.push(`⚠️ ${it.label}：${it.count} 名（${it.names}${more}）`)
  }
  if (!report.totalStudents) {
    lines.push('⚠️ 还没有学生档案 —— 先去「首页」生成示例数据或导入名单，再谈体检')
  }
  for (const it of report.orphanIssues) {
    found = true
    lines.push(`⚠️ ${it.label}：${it.count} 条记录没有关联学生`)
  }
  if (report.ambiguousCount) {
    found = true
    lines.push(`⚠️ ${report.ambiguousCount} 个重名学生 —— 同名记录存在串档风险，建议核对后在档案里区分`)
  }
  if (!found) {
    lines.push('未发现缺口：学号、紧急联系人、家庭情况齐全，记录栏目里也没有无主记录。')
  }
  lines.push(report.totalOrphans
    ? `共发现 ${report.issueKinds} 类问题；建议先去「学生档案」补全联系人与家庭情况，再清理无主记录。`
    : `共发现 ${report.issueKinds} 类问题；建议先去「学生档案」补全联系人。`)
  return {
    lines,
    refs: [{ label: '学生档案', route: '/students' }],
    narratable: true,
    containsNames: false
  }
}

/** answer.js 用：把纯 store 变成体检草稿
 * @param {any} store
 * @param {any} opts
 */
export function buildDataHealth (store, opts) {
  return buildDataHealthDraft(runDataHealth(store))
}
