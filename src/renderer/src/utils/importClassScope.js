/**
 * 学生名单在单班工作区中的班级锁定。
 *
 * 空班级行归入当前班；明确写了其他班时保留错误、拒绝该行。这里不静默改写
 * 用户文件里的事实，所有被跳过的行都带原文件行号，交由导入预演展示。
 *
 * @param {Array<Record<string, any>>} rows
 * @param {Array<{line?: number}>} lines
 * @param {string} className
 */
export function lockRowsToClass(rows, lines, className) {
  const locked = String(className || '').trim()
  if (!locked) {
    return {
      rows: Array.isArray(rows) ? rows : [],
      lines: Array.isArray(lines) ? lines : [],
      errors: []
    }
  }

  const kept = []
  const keptLines = []
  const errors = []
  for (let i = 0; i < (rows || []).length; i++) {
    const row = rows[i] || {}
    const actual = String(row.class || row.className || '').trim()
    if (actual && actual !== locked) {
      errors.push({
        line: Number(lines?.[i]?.line) || i + 2,
        reason: `班级「${actual}」不属于当前工作区「${locked}」`
      })
      continue
    }
    kept.push({ ...row, class: locked })
    keptLines.push(lines?.[i] || { line: i + 2 })
  }
  return { rows: kept, lines: keptLines, errors }
}
