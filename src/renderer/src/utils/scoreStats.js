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
 * 计算一组成绩的统计量。
 *
 * @param {Object[]} list 成绩记录（score / fullScore 可能是字符串）
 * @returns {{
 *   count: number, sum: number, avg: number|null,
 *   passRate: number, excellentRate: number,
 *   failingCount: number, failingSubjects: string
 * }}
 */
export function computeScoreStats(list) {
  const records = Array.isArray(list) ? list : []

  // 只有分数能解析成数字的记录才参与平均分 —— 否则 NaN 会污染整个和
  const scored = records
    .map(r => ({ record: r, score: toNum(r?.score) }))
    .filter(item => Number.isFinite(item.score))

  const sum = scored.reduce((acc, item) => acc + item.score, 0)
  const count = scored.length

  // 及格率 / 优秀率的样本是"分数和满分都能用"的记录
  const rated = records
    .map(r => ({ record: r, score: toNum(r?.score), full: fullScoreOf(r) }))
    .filter(item => Number.isFinite(item.score))

  const failing = rated.filter(item => item.score / item.full < 0.6)
  const passed = rated.filter(item => item.score / item.full >= 0.6)
  const excellent = rated.filter(item => item.score / item.full >= 0.85)

  return {
    count,
    sum,
    avg: count ? sum / count : null,
    passRate: rated.length ? Math.round(passed.length / rated.length * 100) : 0,
    excellentRate: rated.length ? Math.round(excellent.length / rated.length * 100) : 0,
    failingCount: failing.length,
    failingSubjects: failing
      .map(item => item.record?.subject || item.record?.course || '未知')
      .join('、')
  }
}
