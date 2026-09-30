/**
 * 健康评分工具
 * 参考矿山智工 health.js 的四因子模型
 * 可复用于学生健康档案评估
 */

/**
 * 计算学生综合健康评分
 * @param {Object} student - 学生数据
 * @param {Object} context - 上下文数据
 * @returns {Object} { score, level, factors }
 */
export function calculateHealthScore(student, context = {}) {
  const factors = []
  let totalScore = 100

  // 因子1：学业状态（40分）
  const academicScore = calculateAcademicFactor(student, context)
  factors.push({ name: '学业', score: academicScore.score, desc: academicScore.desc })
  totalScore -= (40 - academicScore.score * 0.4)

  // 因子2：出勤情况（25分）
  const attendanceScore = calculateAttendanceFactor(student, context)
  factors.push({ name: '出勤', score: attendanceScore.score, desc: attendanceScore.desc })
  totalScore -= (25 - attendanceScore.score * 0.25)

  // 因子3：心理状态（20分）
  const psychScore = calculatePsychFactor(student, context)
  factors.push({ name: '心理', score: psychScore.score, desc: psychScore.desc })
  totalScore -= (20 - psychScore.score * 0.2)

  // 因子4：行为表现（15分）
  const behaviorScore = calculateBehaviorFactor(student, context)
  factors.push({ name: '行为', score: behaviorScore.score, desc: behaviorScore.desc })
  totalScore -= (15 - behaviorScore.score * 0.15)

  const finalScore = Math.max(0, Math.min(100, Math.round(totalScore)))
  const level = finalScore >= 85 ? 'A' : finalScore >= 70 ? 'B' : finalScore >= 60 ? 'C' : 'D'

  return { score: finalScore, level, factors }
}

function calculateAcademicFactor(student, context) {
  const scores = (context.scores || []).filter(s => s.studentId === student.id)
  if (!scores.length) return { score: 60, desc: '暂无成绩数据' }
  const avg = scores.reduce((sum, s) => sum + (s.score / (s.fullScore || 100) * 100), 0) / scores.length
  const failed = scores.filter(s => s.score / (s.fullScore || 100) < 0.6).length
  return {
    score: Math.round(avg),
    desc: failed > 0 ? `${failed}门不及格` : '成绩正常'
  }
}

function calculateAttendanceFactor(student, context) {
  const records = (context.attendance || []).filter(a => a.studentId === student.id)
  if (!records.length) return { score: 100, desc: '暂无缺勤记录' }
  const absent = records.filter(a => a.status === '缺勤').length
  const late = records.filter(a => a.status === '迟到').length
  const penalty = absent * 10 + late * 3
  return {
    score: Math.max(0, 100 - penalty),
    desc: absent > 0 ? `缺勤${absent}次` : late > 0 ? `迟到${late}次` : '全勤'
  }
}

function calculatePsychFactor(student, context) {
  const focus = (context.focus || []).find(f => f.studentId === student.id)
  if (!focus) return { score: 100, desc: '无心理关注' }
  const levelScore = { L1: 20, L2: 50, L3: 80 }
  return {
    score: levelScore[focus.level] || 80,
    desc: `${focus.level}级关注：${focus.category}`
  }
}

function calculateBehaviorFactor(student, context) {
  const disciplines = (context.discipline || []).filter(d => d.studentId === student.id)
  if (!disciplines.length) return { score: 100, desc: '无处分记录' }
  return {
    score: Math.max(0, 100 - disciplines.length * 30),
    desc: `${disciplines.length}条处分记录`
  }
}