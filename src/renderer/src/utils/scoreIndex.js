/**
 * 成绩记录的按姓名索引（C2）。
 *
 * 病根：`Scores.vue:scoreRecs()` 每被调用一次就把**整张成绩表**过滤一遍。
 * 而它的调用点是"每个学生 × 每个班 × 每种统计"——一个班卡片里，每个学生要
 * 走「不及格人次 + 学分加权均分」两次，班级统计再走两次。演示数据 5000 条成绩、
 * 几百个学生时，一次 computed 就是几百万次比较，且每次筛选条件变化都重算。
 *
 * 索引把"按姓名找"从 O(全表) 降到 O(1)，剩下的按学期过滤只在**这个人自己的**
 * 十几条上做。
 *
 * 语义必须与原来的 `scores.filter(r => r.studentName === name)` 逐条一致：
 *   · 同一姓名下的**顺序保持原表顺序**（调用方有 `[...sorted].reverse()` 之类的
 *     取"最新"逻辑，顺序一动结果就变）；
 *   · 姓名为空的记录**不建索引**——原筛选条件是 `studentName === name`，
 *     而 name 恒为非空字符串，空名记录永远匹配不上。
 */
export function buildScoreIndex(scores) {
  const byName = new Map()
  for (const r of scores || []) {
    const name = r && r.studentName
    if (!name) continue
    const list = byName.get(name)
    if (list) list.push(r)
    else byName.set(name, [r])
  }
  return byName
}

/**
 * 取某人的成绩记录，可再按学期限定。
 *
 * sem 用的是**子串匹配**（`examName.includes(sem)`），与原来的写法一致：
 * 学期名来自 `Scores.vue` 用正则从 examName 里抠出来的那批字符串，
 * 但保留子串匹配 = 调用方以后传别的片段也不会突然筛不出东西。
 */
export function scoreRecsOf(index, name, sem) {
  const list = index.get(name)
  if (!list) return []
  if (!sem) return list
  return list.filter(r => (r.examName || '').includes(sem))
}
