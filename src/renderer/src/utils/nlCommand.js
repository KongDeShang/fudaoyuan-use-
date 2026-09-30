/**
 * 自然语言命令解析
 * 参考矿山智工 nlCommand.js
 * 支持语音/文字输入的意图识别
 */

/**
 * 解析自然语言命令
 * @param {string} text - 输入文本
 * @returns {Object} { intent, params }
 */
export function parseCommand(text) {
  const t = text.trim()

  // 查询学生
  if (t.includes('查') && (t.includes('学生') || t.includes('找'))) {
    const name = extractName(t)
    return { intent: 'query_student', params: { name } }
  }

  // 添加学生
  if (t.includes('添加') || t.includes('新增') || t.includes('录入')) {
    if (t.includes('学生')) {
      return { intent: 'add_student', params: { text: t } }
    }
  }

  // 记录谈话
  if (t.includes('谈话') || t.includes('谈心')) {
    const name = extractName(t)
    return { intent: 'record_talk', params: { name, text: t } }
  }

  // 查看统计
  if (t.includes('统计') || t.includes('多少') || t.includes('数据')) {
    return { intent: 'show_stats', params: {} }
  }

  // 导出
  if (t.includes('导出') || t.includes('下载')) {
    return { intent: 'export', params: { type: guessExportType(t) } }
  }

  // 预警
  if (t.includes('预警') || t.includes('关注') || t.includes('重点')) {
    return { intent: 'show_alerts', params: {} }
  }

  return { intent: 'unknown', params: { text: t } }
}

/**
 * 从文本中提取中文姓名
 */
function extractName(text) {
  // 简单匹配：2-3个中文字符
  const match = text.match(/[一-龥]{2,3}/)
  return match ? match[0] : ''
}

/**
 * 推测导出类型
 */
function guessExportType(text) {
  if (text.includes('学生') || text.includes('花名册')) return 'students'
  if (text.includes('成绩')) return 'scores'
  if (text.includes('考勤')) return 'attendance'
  return 'all'
}