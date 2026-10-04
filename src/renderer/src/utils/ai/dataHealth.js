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
 */

/** 体检一个学生档案字段：缺多少人、前几名名单（带班级） */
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
 * @param {Object} store 纯数据 store（students + 各记录集合）
 * @returns {{
 *   studentIssues: Array<{label,count,names,rest}>,
 *   orphanIssues:  Array<{label,count}>,
 *   totalStudents: number, totalOrphans: number,
 *   ok: boolean, grade: string
 * }}
 */
export function runDataHealth (store) {
  const students = store.students || []
  const total = students.length
  const studentIssues = []
  if (total) {
    studentIssues.push(missingOf(students, s => !s || !s.studentNo, '学号未填写'))
    studentIssues.push(missingOf(students, s => !s || !NAME_RE.test(s.emergencyPhone || ''), '紧急联系人电话未填写'))
    studentIssues.push(missingOf(students, s => !s || !s.family || !s.family.count, '家庭情况未收集'))
  }

  // 各记录栏目里"没关联到学生"的无主记录（studentName 为空）
  const ORPHAN_SCOPES = [
    ['talks', '谈心谈话'], ['scores', '成绩'], ['psych', '心理摸排'],
    ['warnhelp', '学业预警'], ['finance', '家庭困难'], ['honor', '评优榜样'],
    ['discipline', '记过处分'], ['safety', '安全事件'],
    ['comp_awards', '竞赛获奖'], ['comp_works', '科创成果'],
    ['party', '党团发展'], ['org', '班团组织'],
    ['leave', '假期动向'], ['stay', '校外住宿'], ['pcontact', '家长联系'],
    ['graduate', '毕业去向'], ['focus', '重点学生'], ['attendance', '考勤']
    // comp 赛事目录 / 主题班会刻意不在列：竞赛与班会是按赛事/班级组织，
    // 记录没有学生姓名字段是正常 schema；获奖与成果（comp_awards/comp_works）才带学生
  ]
  const orphanIssues = []
  let totalOrphans = 0
  for (const [key, label] of ORPHAN_SCOPES) {
    const rows = store[key] || []
    const bad = rows.filter(r => !r || !NAME_RE.test(r.studentName || ''))
    if (bad.length) {
      orphanIssues.push({ label, count: bad.length })
      totalOrphans += bad.length
    }
  }

  const issueKinds = studentIssues.filter(i => i.count > 0).length + orphanIssues.length
  const ok = issueKinds === 0
  const grade = ok ? '数据质量良好'
    : issueKinds <= 2 ? '基本完善，个别缺口'
      : '有待补全，建议尽快处理'
  return { studentIssues, orphanIssues, totalStudents: total, totalOrphans, ok, grade, issueKinds }
}

/** 把体检结果组装成 AI 回答草稿 */
export function buildDataHealthDraft (report) {
  const lines = ['数据体检 · 本机数据算出']
  lines.push(`体检范围：${report.totalStudents} 名学生、18 个记录栏目`)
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

/** answer.js 用：把纯 store 变成体检草稿 */
export function buildDataHealth (store, opts) {
  return buildDataHealthDraft(runDataHealth(store))
}
