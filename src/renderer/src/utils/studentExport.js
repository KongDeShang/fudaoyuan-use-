/**
 * 单学生档案导出。
 *
 * 档案是学生数据的唯一聚合出口，这里提供两种导出形态：
 *  - **Markdown**：人类可读的档案文本，可打印、可归档。
 *  - **JSON**：结构化全量数据，可再导入、可交接。
 *
 * 输入统一用 `buildStudentProfile` 的产物，保证导出的和抽屉里看到的是同一份。
 */

import { RECORD_SECTIONS } from './studentProfile'

const RECORD_LABELS = {}
for (const s of RECORD_SECTIONS) RECORD_LABELS[s.key] = s.label

/** 下载一个文件到本地。 */
export function downloadFile(filename, content, mime = 'text/plain') {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** 把档案对象渲染成 Markdown 文本。 */
export function buildStudentMarkdown(student, profile) {
  const lines = []
  const section = (title) => { lines.push('', `## ${title}`, '') }

  lines.push(`# 学生档案 · ${student.name || ''}`)
  lines.push('')
  lines.push(`> 生成时间：${new Date().toLocaleString('zh-CN')}`)
  lines.push('')

  const kv = (pairs) => pairs.forEach(p => {
    if (p && p.value !== '') lines.push(`- **${p.label}**：${p.value}`)
  })

  section('学籍信息')
  kv(profile.basics)
  if (student.notes) { lines.push('- **备注**：' + student.notes) }

  section('户籍与住址')
  kv(profile.household)

  section('联系方式')
  kv(profile.contact)

  const fam = profile.family || { count: '', members: [] }
  if (fam.count || fam.members.length) {
    section('家庭情况')
    if (fam.count) lines.push(`- 家庭人数（含本人）：${fam.count}`)
    for (const m of fam.members) {
      const cells = []
      if (m.name) cells.push(m.name)
      if (m.phone) cells.push(`电话 ${m.phone}`)
      if (m.health) cells.push(`身体 ${m.health}`)
      if (m.job) cells.push(`工作 ${m.job}`)
      if (m.note && m.note !== '无') cells.push(`备注 ${m.note}`)
      lines.push(`- **${m.role || '成员'}**：${cells.length ? cells.join(' · ') : '（未登记）'}`)
    }
  }

  const ac = profile.academics
  section('成绩分析')
  lines.push(`- 平均分：${ac.summary.avg == null ? '-' : ac.summary.avg.toFixed(1)}`)
  lines.push(`- 及格率：${ac.summary.passRate}%`)
  lines.push(`- GPA：${ac.summary.gpa == null ? '-' : ac.summary.gpa.toFixed(3)}（满绩点 4.0）`)
  lines.push(`- 不及格：${ac.summary.failingCount} 门`)
  if (ac.scores.length) {
    lines.push('', '| 科目 | 考试 | 日期 | 分数 |', '|---|---|---|---|')
    for (const s of ac.scores) {
      const full = parseFloat(s.fullScore ?? s.full_score) || 100
      lines.push(`| ${s.subject || s.course || '-'} | ${s.examName || '-'} | ${s.date || '-'} | ${s.score} / ${full} |`)
    }
    lines.push('')
  }

  // 综测成绩
  if (ac.zongce && ac.zongce.length) {
    lines.push('**综测成绩**', '')
    for (const z of ac.zongce) {
      const dims = [
        ['思想品德', z.moral], ['学业水平', z.academic], ['体育健康', z.physical],
        ['美育素养', z.aesthetic], ['劳动实践', z.labor], ['创新实践', z.innovation]
      ].filter(([, v]) => v !== undefined && v !== null && v !== '')
      const dimText = dims.length ? `（${dims.map(([l, v]) => `${l} ${v}`).join('、')}）` : ''
      lines.push(`- **${z.term || '（未填学期）'}**：总分 ${z.total ?? '-'}${z.grade ? `，${z.grade}` : ''}${z.rank ? `，班级第 ${z.rank} 名` : ''}${dimText}`)
    }
    lines.push('')
  }

  // 各记录域
  for (const key of Object.keys(profile.records)) {
    const list = profile.records[key]
    const label = RECORD_LABELS[key] || key
    section(`${label}（${list.length} 条）`)
    if (!list.length) { lines.push('_无记录_'); continue }
    for (const rec of list) {
      const date = rec.date || rec.createdAt || rec.startDate || rec.signDate || ''
      const title = rec.topic || rec.type || rec.title || rec.status || rec.category || rec.subject || rec.position || rec.company || rec.address || ''
      lines.push(`- **${date || '无日期'}** ${title ? '· ' + title : ''}`)
    }
    lines.push('')
  }

  return lines.join('\n')
}

/** 结构化全量 JSON。 */
export function buildStudentJson(student, profile) {
  return JSON.stringify({
    type: 'student-profile',
    exportedAt: new Date().toISOString(),
    student,
    basics: profile.basics,
    household: profile.household,
    contact: profile.contact,
    family: profile.family || { count: '', members: [] },
    academics: profile.academics,
    records: profile.records,
    counts: profile.counts
  }, null, 2)
}

/** 一次性导出该学生（Markdown + JSON 两个文件）。 */
export function exportStudentArchive(student, profile) {
  const name = student.name || student.studentNo || 'student'
  downloadFile(`${name}-档案.md`, buildStudentMarkdown(student, profile), 'text/markdown')
  downloadFile(`${name}-档案.json`, buildStudentJson(student, profile), 'application/json')
}
