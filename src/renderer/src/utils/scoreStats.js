/**
 * 成绩统计。
 *
 * 单独抽成纯函数是因为原来的统计写法有个必现的坑：
 *
 *     list.reduce((acc, s) => acc + (s.score || 0), 0)
 *
 * `acc` 初值是**数字** 0，而 `s.score` 是**字符串**（演示数据 `demo.js` 里就是
 * `score: String(randInt(45, 98))`，导入的表格也一律是字符串）。JS 的 `+` 遇到
 * 字符串就退化成拼接 —— 50 条成绩拼成一个 101 位的数字串，除以条数时 `Number()`
 * 吃掉前导零，页面上的「平均分」变成 `1.8757539374976916e+98`。首屏就能看见。
 *
 * 修法不是原地塞一个 `Number()`，而是把「先转数字」这件事收进一个地方，
 * 让及格率、优秀率、不及格科目这些派生口径共用同一套转换 —— 它们目前
 * 靠除法自动转数字侥幸是对的，但同一条数据用两套隐式规则迟早会分叉。
 */

/**
 * 把可能是字符串的分数转成数字。
 * 空值、非数字一律返回 NaN，由调用方决定怎么处理。
 */
export function toNum(value) {
  if (typeof value === 'number') return value
  if (value === null || value === undefined || value === '') return NaN
  return parseFloat(value)
}

/**
 * 取记录的满分，缺省按 100。
 */
function fullScoreOf(record) {
  const full = toNum(record?.fullScore ?? record?.full_score)
  return Number.isFinite(full) && full > 0 ? full : 100
}

/**
 * 绩点换算（学校制度：百分制 11 档；满分 4.0）。
 */
export function scoreToGpa(score) {
  const s = toNum(score)
  if (!Number.isFinite(s)) return 0
  if (s >= 95) return 4.0
  if (s >= 90) return 3.7
  if (s >= 85) return 3.3
  if (s >= 82) return 3.0
  if (s >= 78) return 2.7
  if (s >= 75) return 2.3
  if (s >= 72) return 2.0
  if (s >= 68) return 1.7
  if (s >= 66) return 1.5
  if (s >= 64) return 1.0
  if (s >= 60) return 0
  return 0
}

/**
 * 计算一组成绩的统计量。
 *
 * @param {Object[]} list 成绩记录（score / fullScore / credit 可能是字符串）
 * @returns {{
 *   count: number, sum: number, avg: number|null,
 *   passRate: number, gpa: number|null,
 *   failingCount: number, failingSubjects: string
 * }}
 */
export function computeScoreStats(list) {
  const records = Array.isArray(list) ? list : []

  // 按科目分组（同一科目可能有补考/重修多条记录）
  const bySubject = new Map()
  records.forEach(r => {
    const key = r.subject || r.course || '未知'
    if (!bySubject.has(key)) bySubject.set(key, [])
    bySubject.get(key).push(r)
  })

  // 每科取最新已出成绩
  const latestOf = list => {
    let latest = null
    for (const r of list) {
      if (Number.isFinite(toNum(r?.score))) latest = r
    }
    return latest
  }

  // 加权平均成绩 = Σ(最新成绩×学分)/Σ学分
  let avgSum = 0
  let avgCredits = 0
  // 平均学分绩点 = Σ(绩点×学分)/Σ学分
  let gpaSum = 0
  let gpaCredits = 0
  bySubject.forEach(list => {
    const latest = latestOf(list)
    if (!latest) return
    const credit = Number.isFinite(toNum(latest.credit)) && toNum(latest.credit) > 0 ? toNum(latest.credit) : 1
    avgSum += toNum(latest.score) * credit
    avgCredits += credit
    gpaSum += scoreToGpa(latest.score) * credit
    gpaCredits += credit
  })

  // 及格率的样本是"分数和满分都能用"的记录
  const rated = records
    .map(r => ({ record: r, score: toNum(r?.score), full: fullScoreOf(r) }))
    .filter(item => Number.isFinite(item.score))

  const failing = rated.filter(item => item.score / item.full < 0.6)
  const passed = rated.filter(item => item.score / item.full >= 0.6)

  return {
    count: rated.length,
    sum: avgSum,
    avg: avgCredits ? avgSum / avgCredits : null,
    passRate: rated.length ? Math.round(passed.length / rated.length * 100) : 0,
    gpa: gpaCredits ? Math.round(gpaSum / gpaCredits * 1000) / 1000 : null,
    failingCount: failing.length,
    failingSubjects: failing
      .map(item => item.record?.subject || item.record?.course || '未知')
      .join('、')
  }
}
